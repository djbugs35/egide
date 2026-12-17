// L'essaim : répartition sur les cibles (MODELE § 6.1), puis comportement et mouvement délégués aux algorithmes
// désignés par le scénario (rouge.tactique) et par l'unité de drone (algos.mouvement).
import {algo, MOUVEMENT_GROUPE} from "./algos.js";
import {cap_vers, depuis_ecef, inverse, vers_ecef} from "./geodesie.js";
import {melanger} from "./hasard.js";
import {OUTILS} from "./outils.js";
import {effet_esquive} from "./reaction.js";
import {connu_du_centre, radar_le_plus_proche, radars_voyants} from "./reseau.js";
import {est_actif, journaliser} from "./tir.js";

/**
 * Rendre l'indice de cible de chaque drone d'un corps de `rouge.nombre` : au plus `concentration_max` par cible
 * (MODELE § 6.1). `nombreCibles` : cibles du monde, centre de conduite visé compris (MODELE § 15.4).
 */
export function repartir_drones(rouge, hasard, nombreCibles) {
  const groupes = Math.min(nombreCibles, Math.ceil(rouge.nombre / rouge.concentration_max));
  const visees = melanger([...Array(nombreCibles).keys()], hasard).slice(0, groupes);
  return Array.from({length: rouge.nombre}, (_, i) => visees[i % groupes]);
}

/** Rendre les compteurs des leurres à ajouter au bilan : vide s'il n'y en a pas (bilan d'avant inchangé). */
export const compteurs_leurres = (scenario) => (scenario.rouge.leurres_nombre ? {leurres_detruits: 0, leurres_parvenus: 0} : {});

/**
 * Rendre les drones de l'essaim, placés à `rayonApparition` m du centre par l'algorithme de comportement.
 * Le moteur tire un cap par cible puis un cap commun, quel que soit le comportement : l'ordre des tirages, donc le
 * déroulement d'une graine, ne dépend pas de la tactique choisie.
 */
export function creer_drones(scenario, registre, cibles, hasard, rayonApparition) {
  const {rouge, theatre} = scenario;
  const comportement = algo(registre, rouge.comportement, "comportement");
  const contexte = {
    rouge, cibles, rayon_apparition: rayonApparition, origine: theatre.origine,
    caps: cibles.map(() => hasard.uniforme(0, 2 * Math.PI)),
    cap_commun: hasard.uniforme(0, 2 * Math.PI),
  };
  const essaim = repartir_drones(rouge, hasard, cibles.length).map((cible, id) => {
    const {position, route, depart} = comportement.planifier_drone(contexte, cible, hasard, OUTILS);
    const geo = {...position, alt: rouge.altitude};
    // Chaque point de route garde son ECEF à l'altitude du drone : un pas ne coûte qu'un changement de repère.
    const points = route.map((point) => ({geo: point, ecef: vers_ecef({...point, alt: rouge.altitude})}));
    return {
      id, cible, vivant: true, arrive: false, vise: false, detection: null, connu: null, depart, route: points,
      geo, ecef: vers_ecef(geo), vitesse: {x: 0, y: 0, z: 0},
    };
  });
  const groupes = creer_groupes(rouge, cibles, essaim.length);
  // Les leurres partent après l'essaim et les groupes : leurs tirages ne déplacent ni l'un ni l'autre.
  return [...essaim, ...groupes, ...creer_leurres(rouge, comportement, cibles, hasard, contexte, essaim.length + groupes.length)];
}

// Écart en latitude entre deux objets d'un même groupe : ils ne partent pas du même point. Environ 1 km.
const ECART_GROUPE_RAD = 1.6e-4;

// Marge au-delà du théâtre pour le point de sortie d'un leurre : le prolongement passe à l'extérieur du disque.
const MARGE_SORTIE = 10_000;

/** Rendre les objets des groupes supplémentaires (MODELE § 27), numérotés à partir de `premier` ; aucun tirage au hasard. */
function creer_groupes(rouge, cibles, premier) {
  let id = premier;
  return (rouge.groupes ?? []).flatMap((groupe, rang) => Array.from({length: groupe.nombre}, (_, k) => {
    const balistique = groupe.trajectoire === "balistique";
    const altitude = balistique ? 0 : groupe.altitude;
    const geo = {lat: groupe.depart_lat + k * ECART_GROUPE_RAD, lon: groupe.depart_lon, alt: altitude};
    const but = {...cibles[groupe.cible], alt: altitude};
    const {distance, azimut_depart} = inverse(geo, but);
    return {
      id: id++, groupe: rang, cible: groupe.cible, vivant: true, arrive: false, vise: false, detection: null, connu: null, depart: groupe.instant,
      route: [{geo: but, ecef: vers_ecef(but)}], geo, ecef: vers_ecef(geo), vitesse: {x: 0, y: 0, z: 0},
      ...(balistique ? {trajectoire: {depart: geo, longueur: distance, cap: azimut_depart, apogee: groupe.apogee}} : {}),
    };
  }));
}


/**
 * Rendre les drones leurres (dummies, MODELE § 6.2) : sans charge d'attaque. Ils sont dans l'essaim de base —
 * même répartition sur les cibles, même tactique, mêmes points de départ — et suivent le plan de vol de leur
 * cible. Numérotés à partir de `premier`.
 */
function creer_leurres(rouge, comportement, cibles, hasard, contexte, premier) {
  const leurres = rouge.leurres_nombre ?? 0;
  // Zéro leurre : aucun tirage, le flux de hasard du reste du monde reste bit à bit identique.
  if (!leurres) return [];
  // Leurre (MODELE § 6.2) : avec un plan de vol DESSINÉ, il suit le plan sans sa jambe finale vers la cible —
  // après le dernier point, il poursuivra en ligne droite. Sans plan, le « plan de vol » est la route vers la
  // cible : il la suit, puis poursuivra en ligne droite au-delà.
  const planDessine = rouge.plan_de_vol.length > 0;
  return repartir_drones({...rouge, nombre: leurres}, hasard, cibles.length).map((cible, k) => {
    const {position, route, depart} = comportement.planifier_drone(contexte, cible, hasard, OUTILS);
    const plan = planDessine && route.length > 1;
    const points = route.map((point) => ({geo: point, ecef: vers_ecef({...point, alt: rouge.altitude})}));
    if (plan) points.pop();
    const geo = {...position, alt: rouge.altitude};
    return {
      id: premier + k, leurre: true, plan, cible, vivant: true, arrive: false, vise: false, detection: null, connu: null,
      depart, route: points, geo, ecef: vers_ecef(geo), vitesse: {x: 0, y: 0, z: 0},
    };
  });
}

/**
 * Faire avancer chaque drone actif de `dt` s par son algorithme de mouvement ; au bout de sa route, il frappe.
 * Un drone réactif visé par un tir air esquive et progresse moins (MODELE § 22.4).
 */
export function avancer_drones(monde, dt) {
  const {rouge} = monde.scenario;
  const mouvement = algo(monde.registre, rouge.algos.mouvement, "mouvement");
  const {perte_vitesse: perte} = effet_esquive(monde);
  for (const drone of monde.drones) {
    if (!est_actif(drone, monde.t)) continue;
    const avant = drone.ecef;
    const groupe = drone.groupe === undefined ? null : rouge.groupes[drone.groupe];
    const pas = (groupe ? groupe.vitesse : rouge.vitesse) * dt * (drone.vise ? 1 - perte : 1);
    const suivant = (groupe ? algo(monde.registre, MOUVEMENT_GROUPE[groupe.trajectoire], "mouvement") : mouvement).avancer(drone, drone.route, pas, OUTILS);
    drone.geo = suivant.geo;
    drone.ecef = suivant.ecef;
    if (suivant.atteints) drone.route.splice(0, suivant.atteints);
    drone.vitesse = {x: (drone.ecef.x - avant.x) / dt, y: (drone.ecef.y - avant.y) / dt, z: (drone.ecef.z - avant.z) / dt};
    if (drone.route.length === 0) {
      if (drone.leurre && !drone.survole) {
        // Leurre (MODELE § 6.2) : sur sa cible, il ne frappe pas — il la survole, puis poursuit en ligne droite
        // (cap de vol courant) au-delà, jusqu'à sortir du théâtre.
        drone.survole = true;
        monde.compteurs.leurres_parvenus++;
        // Avec un plan dessiné, le leurre n'a jamais rejoint sa cible : l'événement ne la nomme pas.
        journaliser(monde, {type: "leurre", cible: drone.plan ? null : drone.cible, drone: drone.id});
        const norme = OUTILS.norme(drone.vitesse);
        if (norme > 0) {
          const {origine, zone_rayon} = monde.scenario.theatre;
          const distance = OUTILS.inverse(drone.geo, origine).distance + zone_rayon + MARGE_SORTIE;
          const but = {...depuis_ecef(OUTILS.ajouter(drone.ecef, drone.vitesse, distance / norme)), alt: 0};
          drone.route.push({geo: but, ecef: vers_ecef({...but, alt: rouge.altitude})});
        } else {
          drone.arrive = true;
        }
      } else {
        drone.arrive = true;
        if (!drone.leurre) {
          monde.fuites[drone.cible]++;
          journaliser(monde, {type: "impact", cible: drone.cible, drone: drone.id});
        }
      }
    }
  }
}

/**
 * Journaliser une détection (MODELE § 17) : le drone, le radar qui le voit, et l'instant où l'information atteint
 * le PC (null : elle n'y arrivera pas). Le drone garde son radar d'origine pour l'inspecteur.
 */
function noter_detection(monde, drone, radar, connu) {
  drone.radar ??= radar;
  journaliser(monde, {type: "detection", drone: drone.id, radar, connu: connu === null || !Number.isFinite(connu) ? null : connu});
}

/** Rendre le cap (rad, depuis le nord) d'un drone : vers le prochain point de sa route (MODELE § 23), 0 une fois arrivé. */
export const cap_drone = (drone) => (drone.route.length ? cap_vers(drone.geo, drone.route[0].geo) : 0);

/**
 * Marquer l'instant où chaque drone est détecté (`detection`) et celui où la conduite l'apprend (`connu`). En réseau
 * complet, c'est le même instant ; en liaisons, l'information part de chaque radar qui le voit et arrive après la
 * latence de son chemin jusqu'à la conduite, jamais si ce radar n'y est pas relié (MODELE § 15.2).
 */
export function detecter_drones(monde) {
  const detection = algo(monde.registre, monde.scenario.radar.algos.detection, "detection");
  const {reseau} = monde;
  for (const drone of monde.drones) {
    if (!est_actif(drone, monde.t)) continue;
    if (reseau.simple) {
      // Après une panne, un drone déjà vu peut rester inconnu : c'est `connu` qui décide de regarder encore.
      if (drone.connu === null && detection.detecte(monde.couverture, drone, OUTILS)) {
        const premiere = drone.detection === null;
        [drone.detection, drone.connu] = [drone.detection ?? monde.t, monde.t];
        // Réseau complet : tous les centres le savent en même temps (une situation par centre devient inutile).
        drone.connus = undefined;
        // Le radar d'origine ne sert qu'au journal (rejeu) : on ne le cherche pas en campagne.
        if (premiere && monde.evenements) noter_detection(monde, drone, radar_le_plus_proche(reseau, drone), monde.t);
      }
      continue;
    }
    // On regarde encore tant qu'un centre en état ne connaît pas le drone (MODELE § 18.1).
    if (drone.connu !== null && reseau.centres.every((c, k) => c.hs || (connu_du_centre(drone, k) ?? Infinity) <= monde.t)) continue;
    const voyants = radars_voyants(detection, monde.couverture, reseau, drone, OUTILS);
    if (!voyants.length) continue;
    // Vu physiquement, même si l'information ne va nulle part.
    const premiere = drone.detection === null;
    drone.detection ??= monde.t;
    const avant = drone.connu;
    drone.connus ??= reseau.centres.map(() => (drone.connu ?? null));
    for (const i of voyants) {
      reseau.latences_centres.forEach((latences, c) => {
        const arrivee = monde.t + latences[i];
        if (Number.isFinite(arrivee) && arrivee < (drone.connus[c] ?? Infinity)) drone.connus[c] = arrivee;
        if (Number.isFinite(arrivee) && arrivee < (drone.connu ?? Infinity)) [drone.connu, drone.radar] = [arrivee, i];
      });
    }
    if (premiere || drone.connu !== avant) noter_detection(monde, drone, drone.connu !== avant ? drone.radar : voyants[0], drone.connu);
  }
}
