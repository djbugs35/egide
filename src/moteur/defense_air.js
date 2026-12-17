// Avions en orbite : orchestration des mises à poste, déplacements et tirs ; les décisions (pistage, allocation,
// mouvement, tir) sont déléguées aux algorithmes du scénario et des unités (MODELE § 8.3 à § 8.5, § 10).
// Chaque avion porte les paramètres de son groupe (type d'avion, arme, altitude) : la flotte peut être hétérogène.
import {conduite_vecteur, enveloppe_vecteur} from "./couvertures.js";
import {algo} from "./algos.js";
import {cap_vers, decaler_lateralement, direct, distance_oblique, inverse, produit_scalaire, soustraire, vers_ecef} from "./geodesie.js";
import {parcourir_voisins} from "./grille.js";
import {OUTILS} from "./outils.js";
import {effet_esquive} from "./reaction.js";
import {acces_avion, connu_du_centre} from "./reseau.js";
import {est_actif, journaliser, plus_proche, resoudre_tir} from "./tir.js";

/** Rendre l'orbite tirée au hasard, uniformément sur le disque défendu. */
function orbite_aleatoire(scenario, groupe, hasard) {
  const {origine, zone_rayon: rayon} = scenario.theatre;
  const distance = rayon * Math.sqrt(hasard.uniforme());
  return {...direct(origine, hasard.uniforme(0, 2 * Math.PI), distance), alt: groupe.altitude};
}

/**
 * Rendre le décalage latéral (m, signé : rang pair −, impair +) de l'avion de rang `i`, depuis l'orbite
 * nominale de sa paire. Compagnon placé à la main : tout l'écart ; compagnon aléatoire (ou seul, effectif
 * impair) : la moitié, pour que la paire soit exactement à `ecart_paire_m` d'un même point.
 */
function decal_paire(groupe, i, placees) {
  const ecart = (i % 2 ? i - 1 : i + 1) < placees.length ? groupe.ecart_paire_m : groupe.ecart_paire_m / 2;
  return (i % 2 ? 1 : -1) * ecart;
}

/**
 * Rendre le point de poste de `avion` décalé latéralement de son `decal_paire`, perpendiculairement au cap
 * orbite→point : deux avions jumelés, décalés du même écart à l'aller comme au but, transitent sur des
 * géodésiques quasi parallèles (MODELE § 8.4, hypothèse écart constant).
 */
function point_paire(avion, point) {
  return avion.decal_paire ? decaler_lateralement(point, cap_vers(avion.orbite, point), avion.decal_paire) : point;
}

// Marges des zones de tir amies (MODELE § 8.4) : le but est repoussé juste hors de zone, à cette distance.
const MARGE_ZONE_TIR = 500;
// Le contournement passe à 1,3 × le rayon de la zone : même marge que le détour rouge (algos/global/reaction/essaim_adaptatif.js).
const MARGE_CONTOURNEMENT = 1.3;
// Sphère locale de la projection plane du détour, comme côté rouge.
const RAYON_TERRE = 6_371_000;

/** Rendre le point de route {geo, ecef} de `geo`, à l'altitude de l'avion. */
const point_de_route = (avion, geo) => ({geo, ecef: vers_ecef({...geo, alt: avion.geo.alt})});

/**
 * Rendre les zones de tir amies (MODELE § 8.4) : la zone de tir de chaque cible, c'est-à-dire l'enveloppe
 * d'engagement de ses postes et batteries en service ; null si l'option est éteinte (quelle que soit
 * l'allocation) ou si l'avion n'y est pas soumis (type « avion » seulement, les vecteurs défensifs en
 * sont exclus).
 */
function zones_tir_ami(monde, avion) {
  if (!monde.scenario.conduite.avions_hors_zones_tir || avion.type !== "avion") return null;
  // Les postes d'une même cible sont co-localisés : une seule zone par position et rayon.
  const zones = [];
  const vus = new Set();
  for (const p of monde.postes) {
    if (p.batterie !== undefined && monde.hs.has(`batterie:${p.batterie}`)) continue;
    const cle = `${p.geo.lat},${p.geo.lon},${p.enveloppe}`;
    if (!vus.has(cle)) {
      vus.add(cle);
      zones.push({geo: p.geo, rayon: p.enveloppe});
    }
  }
  return zones;
}

/** Rendre `point` repoussé juste hors de chaque zone (deux passes : un repoussage peut renvoyer dans une autre zone). */
function repousser_zones(zones, point) {
  let p = point;
  for (let passe = 0; passe < 2; passe++) {
    for (const zone of zones) {
      const {distance} = inverse(zone.geo, p);
      // L'altitude du point est conservée : le repoussage se mesure à plat, sur le disque défendu.
      if (distance < zone.rayon + MARGE_ZONE_TIR) p = {...direct(zone.geo, cap_vers(zone.geo, p), zone.rayon + MARGE_ZONE_TIR), alt: p.alt};
    }
  }
  return p;
}

/** Rendre {x, y} (m) : abscisse le long de la branche d'azimut `azimut` et écart latéral (> 0 à droite) d'un point. */
function projeter(distance, azimutPoint, azimut) {
  const ecart = azimutPoint - azimut;
  const y = RAYON_TERRE * Math.asin(Math.sin(distance / RAYON_TERRE) * Math.sin(ecart));
  const x = RAYON_TERRE * Math.acos(Math.min(1, Math.cos(distance / RAYON_TERRE) / Math.cos(y / RAYON_TERRE)));
  return {x: Math.cos(ecart) > 0 ? x : -x, y};
}

/**
 * Rendre les données du détour autour de `zone` si la branche `depart` → `but` la traverse — distance et azimut
 * depuis `depart` vers le centre, écart latéral, abscisse sur la branche — ou null si la branche reste hors zone.
 */
function zone_sur_le_chemin(depart, but, zone) {
  const {distance: longueur, azimut_depart: azimut} = inverse(depart, but);
  const {distance, azimut_depart: azimutZone} = inverse(depart, zone.geo);
  // Déjà dans la zone : rien à contourner.
  if (distance <= zone.rayon) return null;
  const {x, y} = projeter(distance, azimutZone, azimut);
  if (x <= 0 || x >= longueur || Math.abs(y) >= zone.rayon) return null;
  return {distance, azimut: azimutZone, y, abscisse: x};
}

/** Rendre le point de contournement de `zone`, tangent au cercle de 1,3 × son rayon (idem essaim_adaptatif.js). */
function point_de_detour(depart, zone, chemin) {
  const rho = MARGE_CONTOURNEMENT * zone.rayon;
  // Zone à droite de la branche (y > 0) : on passe à gauche, et inversement.
  const azimut = chemin.azimut + (chemin.y > 0 ? -1 : 1) * Math.asin(Math.min(1, rho / chemin.distance));
  return direct(depart, azimut, Math.sqrt(Math.max(chemin.distance ** 2 - rho ** 2, 0)));
}

/**
 * Rendre la route, depuis la position actuelle de l'avion, vers un but déjà traité : un point de contournement pour
 * chaque zone que la branche traverse, triés le long de la branche. Le contournement est imposé — contrainte de
 * sécurité, pas le calcul d'intérêt du détour rouge.
 */
function route_vers(monde, avion, but) {
  const zones = zones_tir_ami(monde, avion);
  const detours = [];
  if (zones) {
    for (const zone of zones) {
      const chemin = zone_sur_le_chemin(avion.geo, but, zone);
      if (chemin) detours.push({abscisse: chemin.abscisse, point: point_de_detour(avion.geo, zone, chemin)});
    }
    detours.sort((a, b) => a.abscisse - b.abscisse);
  }
  return [...detours.map((d) => point_de_route(avion, d.point)), point_de_route(avion, but)];
}

/**
 * Rendre le but de transit effectif et sa route (MODELE § 8.4) : le point est décalé pour la paire, repoussé juste
 * hors des zones de tir amies, puis contourné.
 */
export function destination_transit(monde, avion, point) {
  const zones = zones_tir_ami(monde, avion);
  const but = zones ? repousser_zones(zones, point_paire(avion, point)) : point_paire(avion, point);
  return {but, route: route_vers(monde, avion, but)};
}

/** Rendre les avions de tous les groupes : orbites placées à la main d'abord, puis tirées au hasard sur le disque. */
export function creer_avions(scenario, hasard) {
  const avions = [];
  for (const groupe of scenario.avions) {
    const placees = groupe.orbites_placees ?? [];
    // Vol par paires (2 par 2) : une orbite nominale par paire — un seul point de départ, chacun décalé latéralement.
    const nominales = new Map();
    for (let i = 0; i < groupe.nombre; i++) {
      const dessinee = i < placees.length;
      let orbite;
      let decal = 0;
      if (!groupe.paires) {
        orbite = dessinee ? {...placees[i]} : orbite_aleatoire(scenario, groupe, hasard);
      } else {
        const paire = i >> 1;
        if (!nominales.has(paire)) {
          const premier = 2 * paire;
          const dessinee_paire = premier < placees.length ? placees[premier] : 2 * paire + 1 < placees.length ? placees[2 * paire + 1] : null;
          nominales.set(paire, {...(dessinee_paire ?? orbite_aleatoire(scenario, groupe, hasard))});
        }
        const nominale = nominales.get(paire);
        // L'orbite dessinée reste telle quelle ; l'écart est perpendiculaire au rayon (vers le centre défendu) : la paire vole côte à côte.
        if (!dessinee) decal = decal_paire(groupe, i, placees);
        orbite = dessinee ? {...placees[i]} : decal ? decaler_lateralement(nominale, cap_vers(nominale, scenario.theatre.origine), decal) : {...nominale};
      }
      avions.push({
        id: avions.length, groupe, orbite, geo: {...orbite}, ecef: vers_ecef(orbite), etat: "orbite", point: null, cap: 0,
        prochain_tir: 0, guidage: groupe.arme.guidage, munitions: groupe.emport_nombre, type: groupe.type_vecteur ?? "avion", perdu: false,
        decal_paire: decal,
      });
    }
  }
  return avions;
}

/** Rendre le drone actif le plus proche qui se rapproche de l'avion à portée de son capteur de conduite (MODELE § 25.2), ou null. */
export function drone_approchant(monde, avion) {
  let retenu = null;
  let meilleure = conduite_vecteur(avion.groupe);
  parcourir_voisins(monde.index, avion.ecef, meilleure, (drone) => {
    if (!est_actif(drone, monde.t) || drone.trajectoire) return;
    const versAvion = soustraire(avion.ecef, drone.ecef);
    const ecart = distance_oblique(avion.ecef, drone.ecef);
    if (ecart <= meilleure && produit_scalaire(versAvion, drone.vitesse) > 0) {
      meilleure = ecart;
      retenu = drone;
    }
  });
  return retenu;
}

/**
 * Réaffecter les avions libres (armés, sans drone en approche, joignables par le réseau) par les algorithmes de
 * pistage et d'allocation. Chaque centre affecte les avions qu'il joint le plus vite, sur sa propre situation : les
 * drones qu'il connaît depuis au moins le délai de réaction (MODELE § 18.2).
 */
export function planifier_avions(monde) {
  for (const avion of monde.avions) avion.acces = acces_avion(monde.reseau, avion, monde.scenario.avions.indexOf(avion.groupe));
  // Un avion sous ordre (ou dont l'ordre est en route) n'est pas réaffecté avant d'avoir rallié son point.
  const libres = monde.avions.filter((avion) => avion.acces && avion.munitions > 0 && !avion.ordre && !avion.consigne?.ordre && !drone_approchant(monde, avion));
  monde.reseau.centres.forEach((_, c) => {
    const siens = libres.filter((avion) => avion.acces.centre === c);
    if (siens.length) affecter(monde, c, siens);
  });
}

/** Affecter les avions libres `siens` du centre `c` aux pistes des drones qu'il connaît. */
function affecter(monde, c, siens) {
  const {conduite} = monde.scenario;
  const connus = monde.drones.filter((drone) => {
    const connu = connu_du_centre(drone, c);
    // MODELE § 27.4 : un avion n'engage pas une trajectoire balistique.
    return est_actif(drone, monde.t) && !drone.trajectoire && connu !== null && monde.t - connu >= conduite.delai_reaction;
  });
  const pistes = algo(monde.registre, conduite.pistage, "pistage").pister(connus, OUTILS);
  // Un centre secondaire peut avoir son propre algorithme d'allocation (déploiement, MODELE § 21.3).
  const allocation = (c > 0 && monde.scenario.reseau.centres[c - 1]?.allocation) || conduite.allocation;
  // Contexte d'allocation : C2 en service, cibles (hors le CDC visé, qui est déjà un C2) et rayon de protection
  // (lus par protection_zone, MODELE § 8.3).
  const contexte = {
    centres: monde.reseau.centres.filter((c) => !c.hs).map(({id, geo}) => ({id, geo})),
    cibles: monde.cibles.map((c, i) => (c.conduite ? null : {id: `cible:${i}`, geo: c.geo})).filter(Boolean),
    rayon_protection: conduite.rayon_protection,
  };
  for (const {avion, point, explication} of algo(monde.registre, allocation, "allocation").allouer(siens, pistes, OUTILS, contexte)) {
    // L'explication est facultative pour un algorithme d'allocation ; l'inspecteur l'affiche quand elle existe.
    // Nouvelle mission (l'avion n'était pas déjà en route) : journalisée pour le suivi de l'information (MODELE § 17).
    const nouvelle = Boolean(point && avion.etat !== "ralliement" && !avion.consigne);
    if (nouvelle) {
      journaliser(monde, {type: "mission", avion: avion.id, point, effectif: explication?.retenue?.effectif ?? null, arrivee: monde.t + avion.acces.latence, depuis: avion.acces.sol, centre: c});
    }
    avion.decision = {t: monde.t, point, explication, arrivee: monde.t + avion.acces.latence};
    // La consigne met la latence de la liaison à arriver (MODELE § 15.2) ; sans latence, elle s'applique aussitôt.
    if (avion.acces.latence > 0) avion.consigne = {t: monde.t + avion.acces.latence, point, ordre: false, nouvelle};
    else executer_consigne(monde, avion, point);
  }
}

/**
 * Appliquer une consigne de la conduite : rallier `point`, ou revenir sur l'orbite s'il n'y en a pas. Le but et la
 * route tiennent compte des zones de tir amies (MODELE § 8.4) ; le retour sur l'orbite reste direct : seule la mise
 * à poste et son transit sont contraints.
 */
function executer_consigne(monde, avion, point) {
  if (point) {
    const {but, route} = destination_transit(monde, avion, point);
    Object.assign(avion, {etat: "ralliement", point: but, route});
  } else if (avion.etat !== "orbite") {
    Object.assign(avion, {etat: "retour", point: avion.orbite, route: [point_de_route(avion, avion.orbite)]});
  }
}

/** Appliquer les consignes et ordres arrivés à leur avion (après la latence de la liaison). */
export function livrer_consignes(monde) {
  for (const avion of monde.avions) {
    const consigne = avion.consigne;
    if (!consigne || consigne.t > monde.t) continue;
    avion.consigne = null;
    if (avion.munitions === 0) continue;
    // Seule la réception d'une nouvelle mission ou d'un ordre se journalise : pas chaque mise à jour du point.
    if (consigne.point && (consigne.nouvelle || consigne.ordre)) journaliser(monde, {type: "reception", avion: avion.id, ordre: consigne.ordre});
    if (consigne.ordre) {
      const {but, route} = destination_transit(monde, avion, {...consigne.point, alt: avion.geo.alt});
      Object.assign(avion, {etat: "ralliement", point: but, route, ordre: true});
    } else executer_consigne(monde, avion, consigne.point);
  }
}

/** Déplacer `avion` de `pas` m le long de `avion.route` (les points atteints sont consommés) ; vrai si la route est terminée. */
function deplacer(monde, avion, pas) {
  const mouvement = algo(monde.registre, avion.groupe.algos.mouvement, "mouvement");
  const suivant = mouvement.avancer(avion, avion.route, pas, OUTILS);
  if (suivant.atteints) avion.route.splice(0, suivant.atteints);
  if (suivant.geo.lat !== avion.geo.lat || suivant.geo.lon !== avion.geo.lon) avion.cap = cap_vers(avion.geo, suivant.geo);
  avion.geo = suivant.geo;
  avion.ecef = suivant.ecef;
  return avion.route.length === 0;
}

/** Déplacer les avions de `dt` s : vers le drone en approche à la vitesse d'engagement, sinon vers leur point. */
export function avancer_avions(monde, dt) {
  for (const avion of monde.avions) {
    if (avion.perdu) continue;
    const {vitesse_mise_a_poste: vitesse, vitesse_engagement: vitesseEngagement} = avion.groupe;
    const menace = avion.munitions > 0 ? drone_approchant(monde, avion) : null;
    if (menace) {
      // L'avion accroche un drone avec son propre capteur : il le poursuit sans attendre la conduite. La poursuite
      // ne se soucie pas des zones de tir : c'est l'attaque, et le but se déplace (route refaite à chaque pas).
      if (avion.etat !== "engagement" || avion.contact !== menace.id) journaliser(monde, {type: "contact", avion: avion.id, drone: menace.id});
      avion.contact = menace.id;
      avion.etat = "engagement";
      avion.route = [point_de_route(avion, menace.geo)];
      deplacer(monde, avion, vitesseEngagement * dt);
      continue;
    }
    if (avion.etat === "engagement") {
      avion.etat = avion.ordre ? "ralliement" : "poste";
      // L'ordre reprend l'avion : la route vers son point est refaite depuis sa position actuelle (la poursuite l'a
      // éloigné), contournements compris. Le point est déjà traité (paire, zones) : on ne le recalcule pas.
      if (avion.etat === "ralliement") avion.route = route_vers(monde, avion, avion.point);
    }
    if (avion.etat !== "ralliement" && avion.etat !== "retour") continue;
    if (deplacer(monde, avion, vitesse * dt)) {
      avion.etat = avion.etat === "retour" ? "orbite" : "poste";
      avion.ordre = false;
    }
  }
}

/**
 * Faire tirer chaque avion prêt sur le drone non visé le plus proche à portée (MODELE § 4.2) ; l'algorithme de tir
 * de l'arme donne le temps de vol et la durée pendant laquelle l'avion ne peut plus tirer.
 */
export function tirer_air(monde) {
  for (const avion of monde.avions) {
    const {arme} = avion.groupe;
    // Un brouilleur ne tire pas : son effet de zone est résolu par brouiller() (MODELE § 19.3).
    if (avion.munitions === 0 || avion.perdu || arme.type === "brouillage" || monde.t < avion.prochain_tir) continue;
    const drone = plus_proche(monde, avion.ecef, enveloppe_vecteur(avion.groupe), true);
    if (!drone) continue;
    const tir = algo(monde.registre, arme.algos.tir, "tir");
    const {vol, occupation} = tir.planifier_tir(arme, distance_oblique(avion.ecef, drone.ecef));
    avion.munitions--;
    avion.prochain_tir = monde.t + occupation;
    drone.vise = true;
    monde.compteurs.tirs_air++;
    monde.tirs_en_vol.push({drone, impact: monde.t + vol, pk: arme.pk, origine: {...avion.geo}, tireur: avion.id});
    // Un intercepteur à usage unique est son arme : il se perd en frappant (MODELE § 19.2).
    if (avion.groupe.consomme_au_tir) {
      avion.perdu = true;
      monde.compteurs.intercepteurs_perdus++;
    }
  }
}

/**
 * Brouiller (MODELE § 19.3) : chaque drone ennemi actif dans le rayon d'un brouilleur est neutralisé avec la
 * probabilité 1 − exp(−Δt / τ) à chaque pas, τ étant la constante de temps du brouillage. Effet de zone notionnel,
 * sans modèle de signal ni de contre-mesure.
 */
export function brouiller(monde, dt) {
  for (const avion of monde.avions) {
    const {arme} = avion.groupe;
    if (arme.type !== "brouillage" || avion.perdu) continue;
    const probabilite = 1 - Math.exp(-dt / arme.constante_temps);
    parcourir_voisins(monde.index, avion.ecef, arme.portee, (drone) => {
      if (!est_actif(drone, monde.t) || distance_oblique(drone.ecef, avion.ecef) > arme.portee) return;
      if (!monde.hasard.succes(probabilite)) return;
      drone.vivant = false;
      monde.compteurs.neutralises_brouillage++;
      journaliser(monde, {type: "brouillage", tireur: avion.id, drone: drone.id, de: {...avion.geo}, vers: {...drone.geo}});
    });
  }
}

/** Résoudre les tirs air dont la roquette arrive à cet instant ; un drone réactif l'a esquivé (MODELE § 22.4). */
export function resoudre_tirs_en_vol(monde) {
  const {reduction} = effet_esquive(monde);
  const restants = [];
  for (const tir of monde.tirs_en_vol) {
    if (tir.impact > monde.t) {
      restants.push(tir);
      continue;
    }
    tir.drone.vise = false;
    if (monde.essaim && est_actif(tir.drone, monde.t)) monde.compteurs.esquives++;
    const details = monde.essaim ? {esquive: reduction} : {};
    resoudre_tir(monde, tir.drone, tir.pk * (1 - reduction), "air", tir.origine, tir.tireur, details);
  }
  monde.tirs_en_vol = restants;
}
