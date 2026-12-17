// Point d'entrée de l'interface : charge le scénario, branche réglages, scope, lecture, tableau et balayage.
import {brancher_choix_langue, charger_langue, traduire_page} from "./langue.js";
import {AlgoInvalide, charger_algos, ids_algos} from "../moteur/algos.js";
import {CatalogueInvalide, charger_unites} from "../moteur/catalogue.js";
import {positions_radars} from "../moteur/radars.js";
import {en_v2, ids_unites, modifier_scenario, resoudre_scenario, ScenarioInvalide} from "../moteur/scenario.js";
import {brancher_balayage, montrer} from "./balayage.js";
import {creer_camera, deplacer, zoomer} from "./camera.js";
import {cadrer_carte, creer_carte, deverrouiller_vue, verrouiller_vue} from "./carte.js";
import {MODES_CAMERA} from "./cameras3d.js";
import {entite_depuis_id, id_depuis_inspection} from "./scene3d.js";
import {creer_vue3d} from "./vue3d.js";
import {charger_index, lire_mode} from "./catalogue_prive.js";
import {lire_reglages_carte, memoriser_reglages_carte, style_carte} from "./carte_style.js";
import {aide_chemin, valeur_effective} from "./chemins.js";
import {CALQUES, calques_par_defaut, lire_calques, memoriser_calques} from "./calques.js";
import {creer_editeur} from "./editeur.js";
import {modifications_reseau_auto} from "./deploiement.js";
import {fiche_perimee, fiches} from "./fiche.js";
import {brancher_panneau_deploiement} from "./panneau_deploiement.js";
import {connexions_html, libelle_noeud, MOYENS_PAR_DEFAUT} from "./reseau_vue.js";
import {connu_du_pc, resume_situation} from "./situation.js";
import {FAMILLES, lignes_journal} from "./journal.js";
import {brancher_autoconfig} from "./autoconfig_panneau.js";
import {enregistrer_dans_bibliotheque, lire_bibliotheque_locale} from "./bibliotheque.js";
import {dessiner_inspection, inspection} from "./inspecteur.js";
import {dessiner_profil} from "./profil.js";
import {altitudes_relief, echantillonner_chemin} from "./relief.js";
import {publier_couleurs} from "./couleurs.js";
import {absorber, creer_effets, sauter} from "./effets.js";
import {echapper_html, format_decimal, format_duree} from "./format.js";
import {decrire} from "./infobulles.js";
import {MULTIPLICATEURS, aller_a, avancer_temps_reel, creer_lecteur} from "./lecteur.js";
import {creer_rejeu, texte_rejeu} from "../moteur/rejeu.js";
import {enregistrer_prereglage, exporter_rejeu, exporter_scenario, lire_prereglages} from "./prereglages.js";
import {brancher_panneaux} from "./panneaux.js";
import {construire_reglages} from "./reglages.js";
import {dessiner_scope, trouver_sous_curseur} from "./scope.js";
import {mettre_a_jour_tableau} from "./tableau.js";
import {debriefer} from "./debriefing.js";
import {est_termine} from "../moteur/monde.js";
import {afficher_debriefing} from "./debriefing_vue.js";
import {generer_incidents, recit_incident} from "./incidents.js";
import {INTERVALLE_RADIO_MS, message_du_lot} from "./radio.js";
import {creer_sons, sons_du_lot} from "./sons.js";
import {creer_traces, echantillonner} from "./traces.js";
import {t} from "../i18n.js";
import {sans_mention, traduire_index} from "../catalogue_langue.js";

const $ = (selecteur) => document.querySelector(selecteur);
const mouvementReduit = matchMedia("(prefers-reduced-motion: reduce)");
// Un tour de faisceau toutes les 4 s simulées : le balayage visible suit le rythme des plots.
const VITESSE_BALAYAGE = (2 * Math.PI) / 4;

const etat = {base: null, modifications: {}, fichiers: {}, registre: {}, lecteur: null, traces: creer_traces(), effets: creer_effets(),
  camera: null, survol: null, angle: 0, dernierTableau: 0, afficher_reglages: null,
  carte: null, sources_carte: {}, reglages_carte: lire_reglages_carte(), cadrage: null, editeur: null, historique: [], retablis: [], inspection: null, derniereInspection: 0,
  calques: lire_calques(), panneaux: null, vue_pc: false, familles: new Set(Object.keys(FAMILLES)), dernierJournal: 0, journal: []};

const brut_courant = () => modifier_scenario(etat.base, etat.modifications);

async function lire_json(chemin) {
  const reponse = await fetch(chemin);
  if (!reponse.ok) throw new Error(`${reponse.status} sur ${chemin}`);
  return traduire_index(chemin, await reponse.json());
}

/** Charger les unités du catalogue que cite `brut` et qui ne sont pas encore en mémoire. */
async function completer_catalogue(brut) {
  const manquantes = ids_unites(brut).filter((id) => !(id in etat.fichiers));
  if (manquantes.length) Object.assign(etat.fichiers, await charger_unites(manquantes, lire_json));
}

/** Charger les algorithmes que fait tourner le scénario résolu et qui ne sont pas encore en mémoire. */
/** Simuler le raid courant et télécharger son rejeu ; seules ses unités entrent dans l'empreinte, comme sous Node. */
async function telecharger_rejeu() {
  const message = $("[data-champ='message']");
  message.textContent = t("vue.app.rejeu_calcul");
  // Le raid occupe le fil principal plusieurs secondes : le message doit s'afficher avant.
  await new Promise((suite) => setTimeout(suite));
  try {
    const brut = brut_courant();
    const enregistrements = await creer_rejeu(brut, await charger_unites(ids_unites(brut), lire_json), etat.registre);
    await exporter_rejeu(texte_rejeu(enregistrements), `egide-g${enregistrements[0].graine}.egide-rejeu`);
    message.textContent = t("vue.app.rejeu_exporte", {images: enregistrements[0].images, duree: enregistrements[0].duree_s});
  } catch (erreur) {
    console.error(erreur);
    message.textContent = t("vue.app.rejeu_impossible", {erreur: erreur.message});
  }
}

async function completer_registre(scenario) {
  const manquants = ids_algos(scenario).filter((id) => !(id in etat.registre));
  const importer = (chemin) => import(new URL(chemin, document.baseURI).href);
  if (manquants.length) Object.assign(etat.registre, await charger_algos(manquants, importer));
}

const contexte_reglages = () => ({
  valeur: (chemin) => valeur_effective(brut_courant(), etat.fichiers, chemin),
  aide: (chemin) => aide_chemin(brut_courant(), etat.fichiers, chemin),
  // Le rayon de protection ne sert qu'à l'allocation « protection de zone » : grisé ailleurs.
  actif: (id) => id !== "rayon_protection" || brut_courant().bleu.conduite?.allocation === "global/allocation/protection_zone",
});

// Section « Aircraft » du tiroir Scénario : la logique d'affectation (MODELE § 8.3) et le vol en paire
// (MODELE § 8.4), sous les curseurs. Le libellé du choix est sur sa propre ligne, la liste en dessous.
const controles_secteur_avions = [
  {
    section: "vue.reglages.section_avions",
    creer: (groupe, surChangement) => {
      const bloc = document.createElement("label");
      bloc.className = "reglage choix";
      bloc.title = t("page.scenario.allocation.title");
      bloc.innerHTML = `<span class="libelle">${t("page.scenario.allocation.texte")}</span><select name="allocation" aria-label="${t("page.scenario.allocation.aria_label")}"></select>`;
      const choix = bloc.querySelector("select");
      choix.addEventListener("change", () => {
        surChangement({"bleu.conduite.allocation": choix.value});
        etat.afficher_reglages(contexte_reglages());
      });
      return bloc;
    },
    rafraichir: (element) => {
      // Un algorithme privé, absent des choix, ne doit pas faire croire que le premier choix est actif.
      const allocation = brut_courant().bleu.conduite?.allocation;
      if (element.querySelector(`[value='${allocation}']`)) element.querySelector("select").value = allocation;
    },
  },
  {
    section: "vue.reglages.section_avions",
    creer: (groupe, surChangement) => {
      const etiquette = document.createElement("label");
      etiquette.className = "interrupteur";
      etiquette.title = t("page.scenario.avions_paires.title");
      etiquette.innerHTML = `<input type="checkbox" name="avions_paires"><span>${t("page.scenario.avions_paires.texte")}</span>`;
      // Vol en paire (2 par 2) : la case règle tous les groupes d'avions du scénario.
      etiquette.querySelector("input").addEventListener("change", (e) =>
        surChangement(Object.fromEntries(brut_courant().bleu.avions.map((g, i) => [`bleu.avions.${i}.paires`, e.target.checked]))));
      return etiquette;
    },
    rafraichir: (element) => {
      element.querySelector("input").checked = brut_courant().bleu.avions.some((g) => g.paires);
    },
  },
  {
    section: "vue.reglages.section_avions",
    creer: (groupe, surChangement) => {
      const etiquette = document.createElement("label");
      etiquette.className = "interrupteur";
      etiquette.title = t("page.scenario.avions_zones_tir.title");
      etiquette.innerHTML = `<input type="checkbox" name="avions_zones_tir"><span>${t("page.scenario.avions_zones_tir.texte")}</span>`;
      etiquette.querySelector("input").addEventListener("change", (e) => surChangement({"bleu.conduite.avions_hors_zones_tir": e.target.checked}));
      return etiquette;
    },
    rafraichir: (element) => {
      element.querySelector("input").checked = Boolean(brut_courant().bleu.conduite?.avions_hors_zones_tir);
    },
  },
];

async function charger() {
  const enLecture = etat.lecteur?.enLecture ?? false;
  const multiplicateur = etat.lecteur?.multiplicateur ?? 1;
  const brut = brut_courant();
  try {
    await completer_catalogue(brut);
    const scenario = resoudre_scenario(brut, etat.fichiers);
    await completer_registre(scenario);
    // En préparation, le raid ne se simule qu'à la sortie de l'éditeur : chaque geste reste immédiat.
    etat.lecteur = creer_lecteur(scenario, etat.registre, {differe: Boolean(etat.editeur?.est_actif()) && etat.editeur.mode() === "edition"});
  } catch (erreur) {
    if (!(erreur instanceof ScenarioInvalide || erreur instanceof CatalogueInvalide || erreur instanceof AlgoInvalide)) throw erreur;
    $("[data-champ='message']").textContent = t("vue.app.scenario_refuse", {erreur: erreur.message});
    return;
  }
  $("[data-champ='message']").textContent = "";
  Object.assign(etat.lecteur, {enLecture, multiplicateur});
  etat.traces = creer_traces();
  etat.effets = creer_effets();
  const {monde} = etat.lecteur;
  const nombres = {avion: monde.avions.length, drone: monde.drones.length, cible: monde.cibles.length, radar: positions_radars(monde.scenario).length, conduite: 1, centre: monde.scenario.reseau.centres.length};
  const existe = etat.inspection && etat.inspection.id < nombres[etat.inspection.type];
  if (etat.inspection && !existe) inspecter(null);
  if (Number.isFinite(etat.lecteur.duree)) $("[name='temps']").max = Math.ceil(etat.lecteur.duree);
  etat.panneau_deploiement?.rafraichir();
  $("[name='graine']").value = brut.simulation.graine;
  cadrer();
  rafraichir_profil();
}

let minuterie = null;
function modifier(modification) {
  Object.assign(etat.modifications, modification);
  clearTimeout(minuterie);
  // Un raid se rejoue en entier pour connaître sa durée : on attend que le curseur se pose.
  minuterie = setTimeout(charger, 200);
}

const avec_carte = () => Boolean(etat.carte) && !etat.reglages_carte.scope_seul;

/** Recaler canevas et caméra sur la vue ; `forcer` recadre même si le théâtre n'a pas changé (double-clic). */
function cadrer(forcer = false) {
  const toile = $("#scope");
  const ratio = devicePixelRatio || 1;
  const [largeur, hauteur] = [Math.round(toile.clientWidth * ratio), Math.round(toile.clientHeight * ratio)];
  // Ne toucher aux tailles que si elles changent : redimensionner relance l'observateur de taille, et une carte
  // redimensionnée à chaque image tombait à 0,5 image/s.
  const tailleChangee = toile.width !== largeur || toile.height !== hauteur;
  if (tailleChangee) [toile.width, toile.height] = [largeur, hauteur];
  $("#vue").classList.toggle("avec-carte", avec_carte());
  const {monde} = etat.lecteur ?? {};
  if (!monde) return;
  const {origine} = monde.scenario.theatre;
  const rayon = monde.rayonDetection * 1.08;
  // En édition, la vue ne bouge pas sous la souris : un radar déposé loin agrandit le théâtre sans recadrer.
  const enEdition = etat.editeur?.est_actif() && !forcer;
  if (!avec_carte()) {
    if (!enEdition || tailleChangee || etat.camera?.type === "carte") etat.camera = creer_camera(toile.clientWidth, toile.clientHeight, rayon, origine);
    return;
  }
  if (tailleChangee) etat.carte.resize();
  etat.camera = {type: "carte", carte: etat.carte, largeur: toile.clientWidth, hauteur: toile.clientHeight};
  // On ne recadre la carte que si le théâtre change : un zoom ou une inclinaison de l'utilisateur sont respectés.
  const cadrage = `${origine.lat},${origine.lon},${rayon}`;
  if (forcer || (cadrage !== etat.cadrage && !enEdition)) cadrer_carte(etat.carte, origine, rayon);
  etat.cadrage = cadrage;
}

function image(maintenant, precedent) {
  // L'image suivante est demandée d'abord : une erreur de dessin ne doit pas figer l'affichage.
  requestAnimationFrame((suivant) => image(suivant, maintenant));
  const {lecteur} = etat;
  if (lecteur && etat.camera) {
    const fini = avancer_temps_reel(lecteur, (maintenant - precedent) / 1000, (monde) => echantillonner(etat.traces, monde));
    if (lecteur.enLecture) etat.angle = (lecteur.monde.t * VITESSE_BALAYAGE) % (2 * Math.PI);
    absorber(etat.effets, lecteur.monde, maintenant);
    annoncer_incidents(lecteur.monde);
    animer_ambiance(lecteur.monde, maintenant);
    if (etat.en_3d) {
      const {monde} = lecteur;
      etat.vue3d.rendre({monde, calques: etat.calques, montre: etat.vue_pc ? (drone) => connu_du_pc(monde, drone) : () => true, percue: etat.vue_pc, camera: $("[name='camera_3d']").value,
        selection: id_depuis_inspection(etat.inspection), inspection: etat.inspection, exageration: Number($("[name='exageration_3d']").value), effets: etat.effets, traces: etat.traces, maintenant});
    } else {
      const ctx = $("#scope").getContext("2d");
      ctx.setTransform(devicePixelRatio || 1, 0, 0, devicePixelRatio || 1, 0, 0);
      dessiner_scope(ctx, etat.camera, {monde: lecteur.monde, traces: etat.traces, effets: etat.effets, maintenant,
        angle: etat.angle, balayage: lecteur.enLecture && !mouvementReduit.matches, survol: etat.survol, calques: etat.calques, percue: etat.vue_pc, inspection: etat.inspection});
      etat.editeur?.dessiner(ctx, etat.camera, lecteur.monde);
      rafraichir_fiche();
      dessiner_inspection(ctx, etat.camera, etat.inspection, lecteur.monde);
    }
    if (fini || maintenant - etat.dernierTableau > 100) rafraichir_commandes(maintenant);
    if (fini) presenter_debriefing(true);
  }
}

/** Mettre à jour le panneau de l'inspecteur (au plus quatre fois par seconde : le texte se lit, il ne s'anime pas). */
function rafraichir_inspection(maintenant, forcer = false) {
  if (!etat.inspection || (!forcer && maintenant - etat.derniereInspection < 250)) return;
  etat.derniereInspection = maintenant;
  $("[data-zone='inspection']").innerHTML = inspection(etat.inspection, etat.lecteur.monde);
}

/** Montrer la fiche de déploiement des éléments sélectionnés dans l'éditeur ; refaite quand la sélection ou le scénario change. */
function rafraichir_fiche() {
  const editeur = etat.editeur;
  const cles = editeur?.est_actif() && editeur.mode() === "edition" ? editeur.selection() : [];
  const signature = `${cles.join(",")}|${etat.historique.length}|${JSON.stringify(etat.modifications).length}|${Boolean(etat.lecteur)}`;
  const courante = {signature, monde: etat.lecteur?.monde};
  if (!fiche_perimee(etat.fiche_affichee, courante)) return;
  etat.fiche_affichee = courante;
  $(".fiche").hidden = !cles.length;
  if (!cles.length || !etat.lecteur) return;
  const nom = (id) => etat.noms_unites?.[id] ?? id;
  etat.fiches = fiches(cles, etat.lecteur.monde, brut_courant(), {index: etat.index_unites ?? [], algos: etat.index_algos ?? [], nom});
  $("[data-zone='fiche']").innerHTML = etat.fiches.map((f, i) => `<section><h3>${echapper_html(f.titre)}</h3>${f.note ? `<p class="note">${echapper_html(f.note)}</p>` : ""}
    ${f.controles.map((c, j) => controle_html(c, i, j)).join("")}${f.noeud ? connexions_html(etat.lecteur.monde, f.noeud) : ""}</section>`).join("");
}

/** Rendre le HTML d'un contrôle de fiche, repéré par sa fiche `i` et son rang `j`. */
function controle_html(c, i, j) {
  const repere = `data-fiche="${i}" data-controle="${j}"`;
  const option = (o) => `<option value="${echapper_html(o.valeur)}" ${o.valeur === c.valeur ? "selected" : ""}${o.titre ? ` title="${echapper_html(o.titre)}"` : ""}>${echapper_html(sans_mention(o.libelle))}</option>`;
  if (c.type === "choix") return `<label>${c.libelle}<select ${repere}>${c.options.map(option).join("")}</select></label>`;
  if (c.type === "nombre") return `<label>${c.libelle}<input type="number" ${repere} value="${c.valeur}" min="${c.min}" step="${c.pas}"></label>`;
  if (c.type === "texte") return `<label>${c.libelle}<input ${repere} value="${echapper_html(c.valeur)}"></label>`;
  return `<fieldset ${repere}><legend>${t("vue.fiche.moyens_legende", {libelle: c.libelle})}</legend>${c.options.map((o) =>
    `<label><input type="checkbox" value="${echapper_html(o.valeur)}" ${c.valeur.includes(o.valeur) ? "checked" : ""}>${echapper_html(sans_mention(o.libelle))}</label>`).join("")}</fieldset>`;
}

/** Appliquer le réglage d'un contrôle de fiche changé par l'utilisateur. */
function brancher_fiche() {
  $("[data-zone='fiche']").addEventListener("change", (e) => {
    const porteur = e.target.closest("[data-controle]");
    if (!porteur) return;
    const controle = etat.fiches[Number(porteur.dataset.fiche)].controles[Number(porteur.dataset.controle)];
    const valeur = controle.type === "cases" ? [...porteur.querySelectorAll("input:checked")].map((c) => c.value)
      : controle.type === "nombre" ? Number(e.target.value) : e.target.value;
    appliquer_edition(controle.modifications(valeur));
  });
}

/** Brancher la sauvegarde du déploiement (bibliothèque du navigateur, export) et l'import d'un fichier de scénario. */
function brancher_sauvegarde() {
  $("[data-action='ranger_deploiement']").addEventListener("click", () => {
    const nom = $("[name='nom_deploiement']").value.trim() || brut_courant().nom;
    const brut = {...brut_courant(), nom};
    $("[data-champ='message']").textContent = enregistrer_dans_bibliotheque(nom, brut) ? t("vue.app.range_bibliotheque", {nom}) : t("vue.app.refus_stockage");
    remplir_bibliotheque();
  });
  $("[data-action='exporter_deploiement']").addEventListener("click", () => {
    const nom = $("[name='nom_deploiement']").value.trim();
    exporter_scenario(nom ? {...brut_courant(), nom} : brut_courant(), `egide-${(nom || "deploiement").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`);
  });
  for (const champ of ["importer_deploiement", "importer_scenario"]) {
    $(`[name='${champ}']`).addEventListener("change", async (e) => {
      const fichier = e.target.files[0];
      e.target.value = "";
      if (!fichier) return;
      try {
        await remplacer_base(JSON.parse(await fichier.text()));
      } catch (erreur) {
        $("[data-champ='message']").textContent = t("vue.app.fichier_illisible", {erreur: erreur.message});
      }
    });
  }
}

function inspecter(cible) {
  etat.inspection = cible;
  $(".inspecteur").hidden = !cible;
  if (cible) rafraichir_inspection(performance.now(), true);
}

/** Remplir le panneau Journal (au plus trois fois par seconde, et seulement s'il est ouvert). */
function rafraichir_journal(maintenant, forcer = false) {
  if (etat.panneaux?.ouvert() !== "journal" || (!forcer && maintenant - etat.dernierJournal < 330)) return;
  etat.dernierJournal = maintenant;
  const lignes = lignes_journal(etat.lecteur.monde).filter((l) => etat.familles.has(l.famille)).slice(-200).reverse();
  etat.journal = lignes;
  $("[data-zone='journal']").innerHTML = lignes.length
    ? lignes.map((l, i) => `<li class="${l.famille}" data-ligne="${i}"><time>${format_duree(l.t)}</time><span>${l.texte}</span></li>`).join("")
    : `<li class="vide"><time></time><span>${t("vue.app.journal_vide")}</span></li>`;
}

function brancher_journal() {
  const filtres = $("[data-zone='filtres_journal']");
  filtres.innerHTML = Object.entries(FAMILLES).map(([id, libelle]) => `<label><input type="checkbox" value="${id}" checked>${t(libelle)}</label>`).join("");
  filtres.addEventListener("change", (e) => {
    if (e.target.checked) etat.familles.add(e.target.value);
    else etat.familles.delete(e.target.value);
    rafraichir_journal(performance.now(), true);
  });
  $("[data-zone='journal']").addEventListener("click", (e) => {
    const ligne = etat.journal[Number(e.target.closest("[data-ligne]")?.dataset.ligne)];
    if (ligne?.cible) inspecter(ligne.cible);
  });
}

// Une annonce reste 6 s à l'écran ; au-delà de 4 à la fois, la plus ancienne s'efface.
const DUREE_ANNONCE_MS = 6000;
const ANNONCES_MAX = 4;
// Après un saut dans le temps, seuls les incidents des 30 dernières secondes simulées s'annoncent : pas d'avalanche.
const FENETRE_ANNONCE_S = 30;

/** Annoncer à l'écran, en 2D comme en 3D, les débuts et fins d'incident apparus au journal (MODELE § 29). */
function annoncer_incidents(monde) {
  const evenements = monde.evenements ?? [];
  if (etat.annonces_monde !== monde || etat.annonces_lues > evenements.length) [etat.annonces_monde, etat.annonces_lues] = [monde, 0];
  const zone = $(".annonces");
  for (; etat.annonces_lues < evenements.length; etat.annonces_lues++) {
    const e = evenements[etat.annonces_lues];
    if (e.type !== "incident" || e.t < monde.t - FENETRE_ANNONCE_S) continue;
    const annonce = document.createElement("li");
    annonce.className = e.debut ? "debut" : "fin";
    annonce.textContent = recit_incident(monde, e);
    zone.append(annonce);
    while (zone.children.length > ANNONCES_MAX) zone.firstElementChild.remove();
    setTimeout(() => annonce.remove(), DUREE_ANNONCE_MS);
  }
}

/** Mettre le bouton Son à l'image de la console : icône, libellé, état pressé. */
function afficher_bouton_son() {
  const bouton = $("[data-action='son']");
  const actif = etat.sons.actif();
  bouton.setAttribute("aria-pressed", String(actif));
  bouton.querySelector("use").setAttribute("href", actif ? "#i-son" : "#i-muet");
  bouton.title = actif ? t("vue.app.son_actif") : t("vue.app.son_coupe");
}

/** Activer ou couper les bruitages ; le clic sert aussi de geste qui autorise le navigateur à jouer du son. */
function basculer_son() {
  etat.sons.basculer();
  afficher_bouton_son();
}

// Une ligne de radio reste 5 s ; deux à la fois au plus, en sous-titres.
const DUREE_RADIO_MS = 5000;
const LIGNES_RADIO_MAX = 2;
// Après un saut dans le temps, ni radio ni son pour ce qui est déjà passé : seulement les 5 dernières secondes simulées.
const FENETRE_AMBIANCE_S = 5;

/** Faire parler la radio et jouer les sons des évènements nouveaux du journal (MODELE § 30). */
function animer_ambiance(monde, maintenant) {
  const evenements = monde.evenements ?? [];
  if (etat.ambiance_monde !== monde || etat.ambiance_lues > evenements.length) [etat.ambiance_monde, etat.ambiance_lues] = [monde, evenements.length];
  const lot = evenements.slice(etat.ambiance_lues).filter((e) => e.t >= monde.t - FENETRE_AMBIANCE_S);
  etat.ambiance_lues = evenements.length;
  if (!lot.length) return;
  let parle = false;
  const texte = maintenant - (etat.radio_derniere ?? -Infinity) >= INTERVALLE_RADIO_MS ? message_du_lot(monde, lot) : null;
  if (texte) {
    etat.radio_derniere = maintenant;
    parle = true;
    const ligne = document.createElement("li");
    ligne.textContent = texte;
    const zone = $(".radio");
    zone.append(ligne);
    while (zone.children.length > LIGNES_RADIO_MAX) zone.firstElementChild.remove();
    setTimeout(() => ligne.remove(), DUREE_RADIO_MS);
  }
  if (etat.lecteur.enLecture) etat.sons.jouer(sons_du_lot(lot, parle));
}

/** Remplir le tiroir de débriefing, et l'ouvrir si `ouvrir` : rien à lire tant que le raid n'est pas fini (MODELE § 28). */
function presenter_debriefing(ouvrir = false) {
  const monde = etat.lecteur?.monde;
  const fini = Boolean(monde?.evenements) && est_termine(monde);
  afficher_debriefing($("[data-zone='debriefing']"), fini ? debriefer(monde) : null);
  if (ouvrir && fini) etat.panneaux.ouvrir("debriefing");
}

function rafraichir_commandes(maintenant) {
  const {lecteur} = etat;
  etat.dernierTableau = maintenant;
  rafraichir_journal(maintenant);
  rafraichir_inspection(maintenant);
  mettre_a_jour_tableau($("#tableau"), lecteur.monde);
  $("[name='temps']").value = lecteur.monde.t;
  $("[data-champ='horloge']").textContent = t("vue.app.horloge", {t: format_duree(lecteur.monde.t), duree: format_duree(lecteur.duree)});
  if (etat.vue_pc) {
    const s = resume_situation(lecteur.monde);
    $("[data-champ='bandeau_pc']").textContent = `${t("vue.app.bandeau_pc", {n: s.connus, en_vol: s.en_vol})}, ${t("vue.app.pistes", {n: s.pistes})}`;
  }
  $("[data-action='lire']").textContent = lecteur.enLecture ? t("vue.app.pause") : lecteur.monde.t >= lecteur.duree ? t("vue.app.rejouer") : t("vue.app.lire");
}

function sauter_a(t) {
  if (t < etat.lecteur.monde.t) etat.traces = creer_traces();
  aller_a(etat.lecteur, t, (monde) => echantillonner(etat.traces, monde));
  sauter(etat.effets, etat.lecteur.monde);
}

function basculer_lecture() {
  const {lecteur} = etat;
  // Lire, c'est quitter l'édition : on ne modifie pas un raid en cours.
  if (etat.editeur?.est_actif()) etat.editeur.activer(false);
  if (lecteur.monde.t >= lecteur.duree) sauter_a(0);
  lecteur.enLecture = !lecteur.enLecture;
}

function basculer_vue_pc() {
  etat.vue_pc = !etat.vue_pc;
  $("[data-action='vue_pc']").setAttribute("aria-pressed", String(etat.vue_pc));
  $("[data-champ='bandeau_pc']").hidden = !etat.vue_pc;
}

function brancher_transport() {
  $("[data-action='vue_pc']").addEventListener("click", basculer_vue_pc);
  $("[data-action='observer']").addEventListener("click", () => basculer_3d());
  $("[name='camera_3d']").innerHTML = MODES_CAMERA.map((m) => `<option value="${m.id}">${t(m.libelle)}</option>`).join("");
  $("[name='terrain']").addEventListener("change", (e) => modifier({"theatre.terrain": e.target.value || null}));
  $("[name='conduite_ciblee']").addEventListener("change", (e) => modifier({"bleu.reseau.conduite_ciblee": e.target.checked}));
  $("[data-action='lire']").addEventListener("click", basculer_lecture);
  $("[data-action='debut']").addEventListener("click", () => sauter_a(0));
  $("[name='temps']").addEventListener("input", (e) => sauter_a(Number(e.target.value)));
  const vitesses = $("[data-zone='vitesses']");
  vitesses.innerHTML = MULTIPLICATEURS.map((m) => `<label><input type="radio" name="vitesse" value="${m}" ${m === 1 ? "checked" : ""}>×${String(m).replace(".", format_decimal(0.5).charAt(1))}</label>`).join("");
  vitesses.addEventListener("change", (e) => (etat.lecteur.multiplicateur = Number(e.target.value)));
  $("[name='graine']").addEventListener("change", (e) => modifier({"simulation.graine": Number(e.target.value)}));
  // Bruitages coupés au départ : un son qui part sans prévenir surprend ; le joueur les active d'un clic (ou M).
  etat.sons = creer_sons(false);
  afficher_bouton_son();
  $("[data-action='son']").addEventListener("click", basculer_son);
  $("[data-action='autre_graine']").addEventListener("click", () => modifier({"simulation.graine": Math.floor(Math.random() * 1e6)}));
  document.querySelectorAll("[name='tactique']").forEach((bouton) => bouton.addEventListener("change", () => modifier({"rouge.tactique": bouton.value})));
  $("[name='essaim_reactif']").addEventListener("change", (e) => modifier({"rouge.reaction": e.target.checked ? "adaptatif" : null}));
  addEventListener("keydown", (e) => {
    if (e.target.closest("input, select, textarea") || e.ctrlKey || e.metaKey || e.altKey) return;
    const edition = etat.editeur?.est_actif();
    // En préparation, Espace et les flèches servent à la carte ; en cours de raid (ordres), ils restent à la lecture.
    const preparation = edition && etat.editeur.mode() === "edition";
    const panneau = /^Digit([1-8])$/.exec(e.code)?.[1];
    if (panneau && !edition) etat.panneaux.basculer(etat.panneaux.ids()[Number(panneau) - 1]);
    if (e.key.toLowerCase() === "e" && !edition) etat.editeur.activer(true);
    if (e.key.toLowerCase() === "m" && !edition) basculer_son();
    if (e.key.toLowerCase() === "v" && !edition) basculer_vue_pc();
    if (e.key.toLowerCase() === "o" && !edition) basculer_3d();
    if (e.key.toLowerCase() === "r" && !edition) $("[name='essaim_reactif']").click();
    if (e.key === "Escape" && !edition && !etat.inspection) etat.panneaux.fermer();
    if (preparation) return;
    if (e.code === "Space") (e.preventDefault(), basculer_lecture());
    if (e.code === "ArrowRight") sauter_a(etat.lecteur.monde.t + 30);
    if (e.code === "ArrowLeft") sauter_a(Math.max(0, etat.lecteur.monde.t - 30));
  });
}

function brancher_scope() {
  const toile = $("#scope");
  const vue = $("#vue");
  const infobulle = $("#infobulle");
  let glisse = null;
  // Zoom et déplacement propres au scope ; en édition, c'est l'éditeur qui reçoit la souris.
  const scope_libre = () => etat.camera?.type === "scope" && !etat.editeur?.est_actif();
  // Les panneaux flottent dans la vue : seuls les gestes faits sur la carte ou le scope la concernent.
  const sur_la_vue = (e) => e.target === toile || Boolean(e.target.closest("#carte, #globe"));
  toile.addEventListener("wheel", (e) => {
    if (!scope_libre()) return;
    e.preventDefault();
    etat.camera = zoomer(etat.camera, e.deltaY < 0 ? 1.15 : 1 / 1.15, {x: e.offsetX, y: e.offsetY});
  }, {passive: false});
  toile.addEventListener("pointerdown", (e) => scope_libre() && (glisse = {x: e.clientX, y: e.clientY}, toile.setPointerCapture(e.pointerId)));
  toile.addEventListener("pointerup", () => (glisse = null));
  vue.addEventListener("dblclick", (e) => {
    // En édition, le double-clic ferme une zone : il ne doit pas recadrer la vue.
    if (etat.editeur?.est_actif() || !sur_la_vue(e)) return;
    e.preventDefault();
    cadrer(true);
  });
  toile.addEventListener("pointermove", (e) => {
    if (!glisse) return;
    etat.camera = deplacer(etat.camera, e.clientX - glisse.x, e.clientY - glisse.y);
    glisse = {x: e.clientX, y: e.clientY};
  });
  // Survol écouté sur la vue entière : sur la carte, le canevas laisse passer la souris à MapLibre.
  vue.addEventListener("pointermove", (e) => {
    if (glisse || !etat.camera || !etat.lecteur) return;
    if (!sur_la_vue(e)) return void (etat.survol = null, montrer(infobulle, null));
    if (etat.en_3d) return survoler_3d(e, infobulle);
    const cadre = vue.getBoundingClientRect();
    etat.survol = trouver_sous_curseur(etat.camera, etat.lecteur.monde, {x: e.clientX - cadre.left, y: e.clientY - cadre.top}, etat.calques, etat.vue_pc);
    montrer(infobulle, etat.survol && decrire(etat.survol, etat.lecteur.monde), e.clientX, e.clientY);
  });
  vue.addEventListener("pointerleave", () => (etat.survol = null, montrer(infobulle, null)));
  // Clic sur une entité : l'inspecter. Un glisser (déplacement de carte) n'est pas un clic.
  let appui = null;
  vue.addEventListener("pointerdown", (e) => (appui = {x: e.clientX, y: e.clientY}));
  vue.addEventListener("click", (e) => {
    if (etat.editeur?.est_actif() || !sur_la_vue(e)) return;
    if (appui && Math.hypot(e.clientX - appui.x, e.clientY - appui.y) > 4) return;
    const cadre = vue.getBoundingClientRect();
    const point = {x: e.clientX - cadre.left, y: e.clientY - cadre.top};
    const touche = etat.en_3d ? entite_depuis_id(etat.lecteur.monde, etat.vue3d.sous_curseur(point.x, point.y)) : trouver_sous_curseur(etat.camera, etat.lecteur.monde, point, etat.calques, etat.vue_pc);
    if (touche) inspecter({type: touche.type, id: touche.type === "conduite" ? 0 : ["cible", "radar", "centre"].includes(touche.type) ? touche.indice : touche.objet.id});
  });
  $("[data-action='fermer_inspecteur']").addEventListener("click", () => inspecter(null));
  addEventListener("keydown", (e) => e.key === "Escape" && !etat.editeur?.est_actif() && inspecter(null));
  new ResizeObserver(() => cadrer()).observe(vue);
}

function rafraichir_reglages() {
  etat.afficher_reglages(contexte_reglages());
  $("[name='conduite_ciblee']").checked = Boolean(brut_courant().bleu.reseau?.conduite_ciblee);
  $("[name='terrain']").value = brut_courant().theatre.terrain ?? "";
  document.querySelector(`[name='tactique'][value='${brut_courant().rouge.tactique}']`).checked = true;
  $("[name='essaim_reactif']").checked = Boolean(brut_courant().rouge.reaction);
}

/** Faire du scénario `brut` la nouvelle base (bibliothèque, auto-configuration) : les modifications repartent de zéro. */
async function remplacer_base(brut) {
  etat.base = en_v2(structuredClone(brut));
  etat.modifications = {};
  etat.historique = [];
  await charger();
  rafraichir_reglages();
  cadrer(true);
}

let bibliotheque = {depot: [], prive: [], locale: {}};
async function remplir_bibliotheque() {
  try {
    bibliotheque.depot = await lire_json("scenarios/index.json");
  } catch {
    bibliotheque.depot = [];
  }
  // Seulement catalogue privé importé : sans lui, ces scénarios citeraient des unités inconnues.
  bibliotheque.prive = lire_mode() === "public" ? [] : await lire_json("prive/scenarios/index.json").catch(() => []);
  bibliotheque.locale = lire_bibliotheque_locale();
  const liste = $("[name='bibliotheque']");
  liste.innerHTML = `<option value="">${t("vue.app.bibliotheque")}</option>`
    + bibliotheque.depot.map((s) => `<option value="depot:${s.id}">${s.nom}</option>`).join("")
    + bibliotheque.prive.map((s) => `<option value="prive:${s.id}">${s.nom}</option>`).join("")
    + Object.keys(bibliotheque.locale).map((nom) => `<option value="locale:${nom}">${t("vue.app.ce_navigateur", {nom})}</option>`).join("");
}

function brancher_bibliotheque() {
  remplir_bibliotheque();
  $("[name='bibliotheque']").addEventListener("change", async (e) => {
    const [source, id] = [e.target.value.split(":")[0], e.target.value.slice(e.target.value.indexOf(":") + 1)];
    if (!source) return;
    const dossiers = {depot: "scenarios", prive: "prive/scenarios"};
    const brut = dossiers[source] ? await lire_json(`${dossiers[source]}/${id}.json`) : bibliotheque.locale[id];
    if (brut) await remplacer_base(brut);
    e.target.value = "";
  });
}

function brancher_prereglages() {
  const liste = $("[name='prereglage']");
  const remplir = () => (liste.innerHTML = `<option value="">${t("vue.app.reglages_enregistres")}</option>${Object.keys(lire_prereglages()).map((nom) => `<option>${nom}</option>`).join("")}`);
  remplir();
  liste.addEventListener("change", () => {
    const choisi = lire_prereglages()[liste.value];
    if (!choisi) return;
    etat.modifications = {...choisi};
    charger().then(rafraichir_reglages);
  });
  $("[data-action='enregistrer']").addEventListener("click", () => {
    const nom = $("[name='nom_prereglage']").value.trim();
    if (!nom) return;
    $("[data-champ='message']").textContent = enregistrer_prereglage(nom, etat.modifications) ? t("vue.app.reglage_enregistre", {nom}) : t("vue.app.refus_stockage");
    remplir();
  });
  $("[data-action='exporter']").addEventListener("click", () => exporter_scenario(brut_courant(), "egide-scenario.json"));
  $("[data-action='exporter_rejeu']").addEventListener("click", telecharger_rejeu);
  $("[data-action='incidents_hasard']").addEventListener("click", () => {
    const brut = brut_courant();
    const {lecteur} = etat;
    // L'éditeur ne connaît pas la durée du raid : on borne alors les incidents à 30 min.
    const duree = Number.isFinite(lecteur?.duree) ? lecteur.duree : 1800;
    modifier(generer_incidents(brut, lecteur?.monde.reseau.radars.length ?? 0, duree, brut.simulation.graine));
  });
  $("[data-action='incidents_retirer']").addEventListener("click", () => modifier({"bleu.reseau.pannes": []}));
  $("[data-action='reinitialiser']").addEventListener("click", () => {
    etat.modifications = {};
    charger().then(rafraichir_reglages);
  });
}

async function charger_sources_carte() {
  const index = await lire_json("cartes/index.json");
  const sources = await Promise.all(index.map(({id}) => lire_json(`cartes/${id}.json`)));
  etat.sources_carte = Object.fromEntries(index.map(({id}, i) => [id, sources[i]]));
}

function brancher_reglages_carte() {
  const panneau = $(".reglages-carte");
  const fonds = Object.entries(etat.sources_carte).filter(([id]) => id.startsWith("fonds/"));
  const choix = panneau.querySelector("[name='fond_carte']");
  choix.innerHTML = fonds.map(([id, source]) => `<option value="${id}" title="${source.conditions}">${source.nom}</option>`).join("");
  choix.value = etat.reglages_carte.fond;
  for (const cle of ["ombrage", "relief_3d", "batiments", "globe", "scope_seul"]) panneau.querySelector(`[name='${cle}']`).checked = Boolean(etat.reglages_carte[cle]);
  panneau.addEventListener("change", (e) => {
    const cle = e.target.name === "fond_carte" ? "fond" : e.target.name;
    etat.reglages_carte = {...etat.reglages_carte, [cle]: e.target.type === "checkbox" ? e.target.checked : e.target.value};
    memoriser_reglages_carte(etat.reglages_carte);
    if (cle === "scope_seul") preparer_carte();
    else if (etat.carte) etat.carte.setStyle(style_carte(etat.sources_carte, reglages_affiches()));
    if (cle === "fond") etat.vue3d?.appliquer_fond(source_fond());
    synchroniser_verrou();
    cadrer(cle === "scope_seul");
  });
}

const edition_de_dessus = () => avec_carte() && Boolean(etat.editeur?.est_actif()) && etat.editeur.mode() === "edition";

/** Rendre les réglages de carte à afficher : en édition, ni relief 3D ni globe (MODELE § 21.6). */
const reglages_affiches = () => (edition_de_dessus() ? {...etat.reglages_carte, relief_3d: false, globe: false} : etat.reglages_carte);

/** Verrouiller la vue de dessus quand on édite sur la carte, et lui rendre ses réglages en sortant. */
function synchroniser_verrou() {
  const voulu = edition_de_dessus();
  if (voulu === Boolean(etat.vue_avant) || !etat.carte) return;
  if (voulu) etat.vue_avant = verrouiller_vue(etat.carte);
  else {
    deverrouiller_vue(etat.carte, etat.vue_avant);
    etat.vue_avant = null;
  }
  if (etat.reglages_carte.relief_3d || etat.reglages_carte.globe) etat.carte.setStyle(style_carte(etat.sources_carte, reglages_affiches()));
}

/** Rendre la source du fond de carte choisi, ou null s'il n'y en a pas. */
const source_fond = () => etat.sources_carte[etat.reglages_carte.fond] ?? null;

/** Passer en vue 3D ou en revenir (MODELE § 23) : même raid, même instant, mêmes calques ; on n'édite qu'en 2D. */
async function basculer_3d(voulu = !etat.en_3d) {
  const bouton = $("[data-action='observer']");
  if (voulu && !etat.vue3d) {
    bouton.disabled = true;
    try {
      // Tuiles préparées par outils/hors_ligne.js : leur absence est le cas courant, pas une erreur.
      const local = await lire_json("hors_ligne/index.json").catch(() => null);
      etat.vue3d = await creer_vue3d($("#globe"), etat.sources_carte, source_fond(), local);
    } catch (erreur) {
      console.warn(t("vue.app.vue3d_indisponible", {erreur: erreur.message}));
      $("[data-champ='message']").textContent = t("vue.app.vue3d_webgl");
      return;
    } finally {
      bouton.disabled = false;
    }
  }
  if (voulu && etat.editeur.est_actif()) etat.editeur.activer(false);
  etat.en_3d = voulu;
  bouton.setAttribute("aria-pressed", String(voulu));
  $("#vue").classList.toggle("observer-3d", voulu);
  if (!voulu) cadrer();
}

// Interroger la scène 3D à chaque mouvement de souris coûte une image : on se limite à quinze fois par seconde.
const PERIODE_SURVOL_3D = 66;
let dernier_survol_3d = 0;

/** Montrer l'infobulle de l'unité survolée en 3D, avec son altitude au-dessus du sol pour une unité en vol. */
function survoler_3d(e, infobulle) {
  if (e.timeStamp - dernier_survol_3d < PERIODE_SURVOL_3D) return;
  dernier_survol_3d = e.timeStamp;
  const cadre = $("#vue").getBoundingClientRect();
  const {monde} = etat.lecteur;
  const entite = entite_depuis_id(monde, etat.vue3d.sous_curseur(e.clientX - cadre.left, e.clientY - cadre.top));
  const altitude = entite && ["drone", "avion"].includes(entite.type) ? `\n${t("vue.app.altitude", {m: Math.round(entite.objet.geo.alt)})}` : "";
  montrer(infobulle, entite && `${decrire(entite, monde)}${altitude}`, e.clientX, e.clientY);
}

/** Charger au besoin le fichier de l'unité `id`, pour en montrer l'aperçu avant de la poser. */
async function preparer_unite(id) {
  // Site sensible et centre C2 de la palette (« special/… ») n'ont pas de fichier : les charger finit en 404.
  if (id && !id.startsWith("special/") && !(id in etat.fichiers)) Object.assign(etat.fichiers, await charger_unites([id], lire_json));
}

/**
 * Créer la carte MapLibre au premier besoin seulement : en vue scope seule, une carte masquée consommait du rendu
 * pour rien. Sans WebGL, les réglages de carte sont grisés et la vue reste au scope.
 */
function preparer_carte() {
  if (etat.carte || etat.reglages_carte.scope_seul || etat.carte_indisponible) return;
  etat.carte = creer_carte($("#carte"), etat.sources_carte, etat.reglages_carte);
  if (etat.carte) return;
  etat.carte_indisponible = true;
  const panneau = $(".reglages-carte");
  panneau.querySelectorAll("select, input:not([name='scope_seul'])").forEach((champ) => (champ.disabled = true));
  panneau.title = t("vue.app.carte_webgl");
}

/** Appliquer un geste d'édition : il s'empile pour l'annulation, puis le raid est recalculé à t = 0. */
async function appliquer_edition(modifications) {
  if (!Object.keys(modifications).length) return;
  etat.historique.push(structuredClone(etat.modifications));
  etat.retablis = [];
  etat.edition_modifiee = true;
  Object.assign(etat.modifications, modifications);
  await recharger_au_meme_instant();
}

async function annuler_edition() {
  if (!etat.historique.length) return;
  etat.retablis.push(structuredClone(etat.modifications));
  etat.modifications = etat.historique.pop();
  etat.edition_modifiee = true;
  await recharger_au_meme_instant();
}

async function retablir_edition() {
  if (!etat.retablis.length) return;
  etat.historique.push(structuredClone(etat.modifications));
  etat.modifications = etat.retablis.pop();
  etat.edition_modifiee = true;
  await recharger_au_meme_instant();
}

// Un échantillon par km le long du plan, au plus 600 : assez fin pour le relief, assez léger pour le navigateur.
const PAS_PROFIL = 1_000;
const ECHANTILLONS_MAX = 600;

/** Mettre à jour la vue en profil du plan de vol, si elle est ouverte. */
async function rafraichir_profil() {
  const panneau = $("#profil");
  const zone = panneau.querySelector("[data-zone='profil']");
  const {rouge} = etat.lecteur?.scenario ?? {};
  if (panneau.hidden || !rouge) return;
  if (rouge.plan_de_vol.length < 2) {
    zone.innerHTML = `<p class="note-profil">${t("vue.app.profil_vide")}</p>`;
    return;
  }
  const brut = echantillonner_chemin(rouge.plan_de_vol, PAS_PROFIL);
  const echantillons = brut.length > ECHANTILLONS_MAX ? echantillonner_chemin(rouge.plan_de_vol, (brut.at(-1).distance / ECHANTILLONS_MAX) * 1.01) : brut;
  const source = Object.entries(etat.sources_carte).find(([id]) => id.startsWith("relief/"))?.[1];
  dessiner_profil(zone, echantillons, null, rouge.altitude);
  const relief = await altitudes_relief(echantillons, source);
  if (relief) dessiner_profil(zone, echantillons, relief, rouge.altitude);
}

/** Recalculer le raid après un geste ; en mode ordres, le rejouer jusqu'à l'instant où l'on était. */
async function recharger_au_meme_instant() {
  const instant = etat.lecteur.monde.t;
  await charger();
  rafraichir_reglages();
  if (instant > 0) sauter_a(instant);
}

function brancher_editeur() {
  const bouton = $("[data-action='editer']");
  etat.editeur = creer_editeur({
    vue: $("#vue"), toile: $("#scope"), barre: $(".barre-edition"),
    camera: () => etat.camera, monde: () => etat.lecteur.monde, brut: brut_courant, calques: () => etat.calques,
    moyen: () => $("[name='moyen_liaison']").value,
    aimantation: () => $("[name='aimantation']").value,
    fichiers: () => etat.fichiers,
    preparer_unite,
    appliquer: appliquer_edition, annuler: annuler_edition, retablir: retablir_edition,
    consigne: $("[data-champ='consigne']"),
    quantite: () => Number($("[name='quantite_depot']").value) || 1,
    nom: (id) => etat.noms_unites?.[id] ?? id,
    signaler: (texte) => ($("[data-champ='message']").textContent = texte),
    choisir_moyen: (id) => {
      $("[name='moyen_liaison']").value = id;
      preparer_unite(id);
    },
    reseau_auto: async () => {
      const {modifications, liaisons, isoles} = modifications_reseau_auto(etat.lecteur.monde, brut_courant(), etat.fichiers);
      if (!liaisons) return void ($("[data-champ='message']").textContent = t("vue.app.aucune_liaison"));
      await appliquer_edition(modifications);
      $("[data-champ='message']").textContent = t(isoles.length ? "vue.app.liaisons_isoles" : "vue.app.liaisons_creees", {n: liaisons, isoles: isoles.map((n) => libelle_noeud(etat.lecteur.monde, n)).join(", ")});
    },
    sur_depot: (id) => {
      preparer_unite(id);
      $("[data-zone='palette']").querySelectorAll("[data-unite]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.unite === id)));
    },
    panoramique: (dx, dy) => {
      if (etat.camera.type === "carte") etat.carte.panBy([-dx, -dy], {duration: 0});
      else etat.camera = deplacer(etat.camera, dx, dy);
    },
    zoom: (facteur, point) => {
      if (etat.camera.type !== "carte") return void (etat.camera = zoomer(etat.camera, facteur, point));
      etat.carte.zoomTo(etat.carte.getZoom() + Math.log2(facteur), {around: etat.carte.unproject([point.x, point.y]), duration: 0});
    },
    sur_activation: (actif, mode) => {
      bouton.setAttribute("aria-pressed", String(actif));
      $(".palette").hidden = !(actif && mode === "edition");
      if (actif && etat.en_3d) basculer_3d(false);
      synchroniser_verrou();
      if (!actif) {
        if (etat.edition_modifiee) charger();
        etat.edition_modifiee = false;
        return;
      }
      // Pour éditer, on dégage la vue : les panneaux se replient.
      etat.panneaux.fermer();
      etat.lecteur.enLecture = false;
      if (mode === "edition") sauter_a(0);
    },
  });
  bouton.addEventListener("click", () => etat.editeur.activer(!etat.editeur.est_actif()));
  // Un menu de la barre se referme dès qu'on revient à la carte.
  $("#scope").addEventListener("pointerdown", () => document.querySelectorAll(".menu-edition[open]").forEach((menu) => (menu.open = false)));
}

// Pastille de légende de chaque calque (classes définies dans style.css).
const PASTILLES = {avions_ir: "ami-plein", avions_laser: "ami-creux", missions: "trait-ami", radars: "radar", reseau: "reseau", couverture: "trait-ami",
  drones_defensifs: "drone-def", balayage: "faisceau", postes: "sol", drones_detectes: "hostile", drones_inconnus: "inconnu", plots: "plots", plan: "trait-hostile",
  tirs: "eclat", messages: "message", cibles: "cible", zones: "zone", anneaux: "trait", icones: "ami-plein"};

function brancher_calques() {
  const zone = $("[data-zone='calques']");
  const groupes = [...new Set(CALQUES.map((c) => c.groupe))];
  zone.innerHTML = groupes.map((groupe) => `<h3>${t(groupe)}</h3>${CALQUES.filter((c) => c.groupe === groupe).map((c) =>
    `<label class="calque"><input type="checkbox" name="calque" value="${c.id}"><i class="${PASTILLES[c.id] ?? ""}"></i>${t(c.libelle)}</label>`).join("")}`).join("");
  const afficher = () => zone.querySelectorAll("[name='calque']").forEach((c) => (c.checked = etat.calques[c.value]));
  const changer = (calques) => {
    etat.calques = calques;
    memoriser_calques(calques);
    afficher();
  };
  zone.addEventListener("change", (e) => changer({...etat.calques, [e.target.value]: e.target.checked}));
  $("[data-action='calques_tous']").addEventListener("click", () => changer(calques_par_defaut()));
  $("[data-action='calques_aucun']").addEventListener("click", () => changer(Object.fromEntries(CALQUES.map((c) => [c.id, false]))));
  afficher();
}

/** Proposer dans la barre d'édition les moyens de liaison du catalogue (unites/liaisons/), radio par défaut. */
async function remplir_moyens() {
  // Catalogue privé importé depuis la page Catalogue : fusionné au public ou à sa place, selon le mode retenu.
  const {index, erreur} = await charger_index(lire_json);
  if (erreur) console.warn(t("vue.app.catalogue_prive", {erreur}));
  etat.index_unites = index;
  etat.index_algos = await lire_json("algos/index.json");
  etat.panneau_deploiement = brancher_panneau_deploiement({racine: $(".palette"), index, armer: (id) => etat.editeur.armer_depot(id), brut: brut_courant, appliquer: appliquer_edition, placer_theatre: () => etat.editeur.choisir_outil("theatre")});
  etat.noms_unites = etat.panneau_deploiement.noms;
  const moyens = index.filter((u) => u.famille === "liaisons" && !u.base);
  const choix = $("[name='moyen_liaison']");
  choix.innerHTML = moyens.map((u) => `<option value="${u.id}">${sans_mention(u.nom)}</option>`).join("");
  // En remplacement, la radio publique par défaut peut manquer : on prend alors une radio V/UHF, sinon le premier moyen.
  const repli = moyens.find((u) => /UHF/i.test(u.nom)) ?? moyens[0];
  choix.value = moyens.some((u) => u.id === MOYENS_PAR_DEFAUT.avions) ? MOYENS_PAR_DEFAUT.avions : repli?.id ?? "";
  // Chargé dès le choix : l'aperçu de portée et le refus d'une liaison trop longue en ont besoin au second clic.
  choix.addEventListener("change", () => preparer_unite(choix.value));
  const terrains = index.filter((u) => u.famille === "terrains" && !u.base);
  $("[name='terrain']").insertAdjacentHTML("beforeend", terrains.map((u) => `<option value="${u.id}">${u.nom}</option>`).join(""));
  // Les algorithmes d'allocation publics, noms et aide traduits (lire_json applique traduire_index) ; l'aide se lit au survol du choix.
  $("[name='allocation']").insertAdjacentHTML("beforeend", etat.index_algos.filter((a) => a.role === "allocation").map((a) => `<option value="${a.id}"${a.description ? ` title="${echapper_html(a.description)}"` : ""}>${a.nom}</option>`).join(""));
}

async function demarrer() {
  // La langue d'abord : chaque texte écrit ensuite par les modules l'est dans la bonne langue.
  await charger_langue(lire_json);
  traduire_page();
  brancher_choix_langue(document.querySelector("[name='langue']"));
  publier_couleurs(document.documentElement);
  await charger_sources_carte();
  brancher_reglages_carte();
  preparer_carte();
  etat.base = en_v2(await lire_json("scenarios/reference.json"));
  etat.afficher_reglages = construire_reglages($("#reglages"), modifier, controles_secteur_avions);
  brancher_transport();
  brancher_scope();
  brancher_editeur();
  brancher_calques();
  await remplir_moyens();
  brancher_journal();
  const autoconfig = brancher_autoconfig($("#autoconfig"), {
    brut: brut_courant, fichiers: () => etat.fichiers, lire_json,
    appliquer: (brut) => remplacer_base(brut),
    enregistrer: (nom, brut) => {
      $("[data-champ='message']").textContent = enregistrer_dans_bibliotheque(nom, brut) ? t("vue.app.range_navigateur", {nom}) : t("vue.app.refus_stockage");
      remplir_bibliotheque();
    },
    exporter: (brut) => exporter_scenario(brut, "egide-autoconfiguration.json"),
  });
  etat.panneaux = brancher_panneaux($("#vue"), $(".rail"), (id) => {
    if (id === "profil") rafraichir_profil();
    if (id === "journal" && etat.lecteur) rafraichir_journal(performance.now(), true);
    if (id === "autoconfig") autoconfig.remplir();
    if (id === "debriefing") presenter_debriefing();
  });
  brancher_prereglages();
  brancher_bibliotheque();
  brancher_fiche();
  brancher_sauvegarde();
  brancher_balayage($("#balayage"), () => ({brut: brut_courant(), fichiers: etat.fichiers}), $("#infobulle"));
  await charger();
  rafraichir_reglages();
  requestAnimationFrame((t) => image(t, t));
  // Captures de la documentation (outils/captures.js) : « ?capture » donne la main sur la lecture et l'inspecteur.
  if (new URLSearchParams(location.search).has("capture")) {
    globalThis.egide_capture = {etat, sauter_a, inspecter, appliquer: appliquer_edition, charger,
      // Position à l'écran d'un point {lat, lon, alt} en radians, ou de (lat, lon) en degrés.
      ecran_de: async (geo) => (await import("./ecran.js")).ecran(etat.camera, geo),
      ecran_deg: async (lat, lon) => (await import("./ecran.js")).ecran(etat.camera, {lat: (lat * Math.PI) / 180, lon: (lon * Math.PI) / 180, alt: 0})};
  }
}

demarrer();
