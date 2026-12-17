// Protection de zone (MODELE § 8.3) : chaque avion protège le C2 ou la cible la plus proche de son orbite. Il
// tient sa position tant qu'aucune piste ne menace ce point — menace : l'extrapolation rectiligne de la piste
// passe à moins du rayon de protection — et part alors intercepter, au point d'interception analytique, la
// menace la plus urgente. Déconfliction : une piste ne prend qu'un avion par point protégé.

export const meta = {
  role: "allocation",
  nom: "Protection de zone (C2 et cibles)",
  fidelite: "notionnel",
  description: "Chaque avion protège le C2 ou la cible la plus proche de son orbite : il tient sa position tant qu'aucune piste ne menace ce point — menace : son extrapolation rectiligne passe à moins du rayon de protection — et part alors intercepter, au point d'interception analytique, la menace dont l'approche la plus proche du point protégé est la plus proche dans le temps. Déconfliction : une piste n'est affectée qu'à un seul avion par point protégé, dans l'ordre d'urgence ; un avion non retenu tient sa position.",
  equations: [
    "menace : min_{t ≥ 0} |P − (d + v t)| < rayon_protection (ECEF), P = C2 ou cible protégé",
    "urgence : t de l'approche la plus proche de P, à égalité l'effectif le plus fort",
    "point = interception analytique, |D + V t| = v_a t + r_arme (idem densite_pistes)",
    "déconfliction : par point protégé, une piste → un seul avion, tri (urgence, effectif, délai, rang)",
  ],
  hypotheses: [
    "Extrapolation rectiligne des pistes dans l'espace ECEF (plan local), horizon de 15 min",
    "Point protégé : le C2 ou la cible la plus proche de l'orbite de l'avion, constant pendant le raid même en transit ; le CDC visé par l'essaim (cible « conduite ») compte une seule fois, comme C2",
    "Une menace doit se jouer dans l'horizon d'interception : au-delà, l'avion ne peut plus répondre",
    "Déconfliction au sein du centre : une piste n'est affectée qu'à un seul avion par point protégé, dans l'ordre d'urgence ; pas de déconfliction entre centres, l'algorithme ne voit que les avions de son centre",
    "Sans menace, l'avion tient sa position (point null)",
  ],
  domaine_validite: "Protection des centres de conduite et des cibles contre des approches quasi linéaires ; pistes à vitesse constante.",
  references: ["Égide, docs/MODELE.md § 8.3 et § 10", "Égide, algos/global/allocation/densite_pistes.js (interception analytique)"],
  parametres: {
    vitesse_mise_a_poste: {unite: "m/s", aide: "Vitesse de ralliement de l'avion."},
    altitude: {unite: "m", aide: "Altitude du groupe : le point visé est pris à cette altitude."},
  },
};

// Même horizon de 15 min que l'allocation par densité : au-delà, l'extrapolation rectiligne ne vaut plus rien.
const HORIZON_INTERCEPTION = 900;

/**
 * Rendre le plus petit délai t ≥ 0 (s) tel qu'un avion parti de `position` à `vitesseAvion` soit à moins de
 * `portee` de la position extrapolée en ligne droite de `cible` ({position, vitesse} en ECEF), ou null. Même
 * trinôme que densite_pistes.js (seconde occurrence : on factorisera à la troisième).
 */
function delai_interception(position, cible, vitesseAvion, portee, outils) {
  const D = outils.soustraire(cible.position, position);
  const V = cible.vitesse;
  const c = outils.produit_scalaire(D, D) - portee * portee;
  if (c <= 0) return 0;
  const a = outils.produit_scalaire(V, V) - vitesseAvion ** 2;
  const b = 2 * (outils.produit_scalaire(D, V) - vitesseAvion * portee);
  if (Math.abs(a) < 1e-9) return b < 0 ? -c / b : null;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  const racines = [(-b - Math.sqrt(discriminant)) / (2 * a), (-b + Math.sqrt(discriminant)) / (2 * a)];
  // a > 0 (cible plus rapide) : la condition tient entre les racines ; a < 0 : au-delà de la plus grande.
  const delai = a > 0 ? Math.min(...racines) : Math.max(...racines);
  return delai >= 0 ? delai : null;
}

/**
 * Rendre {t, ecart} de l'approche la plus proche de `point` (ECEF) par l'extrapolation rectiligne de `drone`
 * ({ecef, vitesse}) : t en s, ecart en m ; null si le drone s'éloigne déjà (l'approche minimale est dans le passé).
 */
function approche_point(drone, point, outils) {
  const D = outils.soustraire(point, drone.ecef);
  const V = drone.vitesse;
  const v2 = outils.produit_scalaire(V, V);
  const t = v2 < 1e-9 ? 0 : outils.produit_scalaire(D, V) / v2;
  if (t < 0) return null;
  return {t, ecart: outils.norme(outils.ajouter(D, V, -t))};
}

/** Rendre le C2 ou la cible la plus proche de l'orbite de `avion` (point protégé, constant pendant le raid), ou null. */
function proteger_point(avion, proteges, outils) {
  if (!proteges.length) return null;
  const base = avion.orbite ?? avion.geo;
  return proteges.reduce((m, p) => (outils.distance_horizontale(base, p.geo) < outils.distance_horizontale(base, m.geo) ? p : m));
}

/** Rendre les pistes qui menacent `protege` et que `avion` peut intercepter : {piste, point, delai, effectif, menace_t}. */
function candidater(avion, protege, pistes, outils, rayon_protection) {
  const {vitesse_mise_a_poste: vitesse, arme, altitude} = avion.groupe;
  const candidats = [];
  pistes.forEach((piste, j) => {
    const menace = approche_point(piste.drone, protege.ecef, outils);
    if (!menace || menace.t > HORIZON_INTERCEPTION || menace.ecart >= rayon_protection) return;
    const delai = delai_interception(avion.ecef, {position: piste.drone.ecef, vitesse: piste.drone.vitesse}, vitesse, arme.portee, outils);
    if (delai === null || delai > HORIZON_INTERCEPTION) return;
    const extrapole = outils.ajouter(piste.drone.ecef, piste.drone.vitesse, delai);
    // La droite ECEF passe sous la surface (≈ d²/8R) : seul le point au sol compte, l'avion garde son altitude.
    candidats.push({piste: j, point: {...outils.depuis_ecef(extrapole), alt: altitude}, delai, effectif: piste.effectif, menace_t: menace.t});
  });
  return candidats;
}

/**
 * Rendre, pour chaque avion libre et dans leur ordre, {avion, point, explication} : null si l'avion n'est pas
 * retenu, sinon le point d'interception analytique. Affectation gloutonne déconflictuée : les paires avion → piste
 * sont triées par (point protégé, urgence, effectif, délai, rang) et, dans cet ordre, une piste ne prend qu'un
 * avion par point protégé et un avion ne prend qu'une piste.
 * `contexte` : {centres [{id, geo}] des C2 en service, cibles [{id, geo}] (hors le CDC visé, déjà un C2),
 * rayon_protection (m)}.
 */
export function allouer(avions, pistes, outils, contexte) {
  const {centres = [], cibles = [], rayon_protection = 0} = contexte ?? {};
  const proteges = [...centres, ...cibles].map((p) => ({id: p.id, geo: p.geo, ecef: outils.vers_ecef(p.geo)}));
  const parAvion = avions.map((avion) => {
    const protege = proteger_point(avion, proteges, outils);
    return {avion, protege, candidats: protege ? candidater(avion, protege, pistes, outils, rayon_protection) : []};
  });
  const paires = [];
  for (const {avion, protege, candidats} of parAvion) for (const cand of candidats) paires.push({avion, protege, ...cand});
  paires.sort((a, b) => (a.protege.id < b.protege.id ? -1 : a.protege.id > b.protege.id ? 1 : 0) || a.menace_t - b.menace_t || b.effectif - a.effectif || a.delai - b.delai || a.avion.id - b.avion.id);
  const pris = new Set();
  const choisis = new Map();
  const parPiste = new Map();
  for (const paire of paires) {
    const cle = `${paire.protege.id}:${paire.piste}`;
    if (pris.has(cle) || choisis.has(paire.avion.id)) continue;
    pris.add(cle);
    choisis.set(paire.avion.id, {candidat: paire, deja_affectes: parPiste.get(paire.piste) ?? 0});
    parPiste.set(paire.piste, (parPiste.get(paire.piste) ?? 0) + 1);
  }
  return parAvion.map(({avion, protege, candidats}) => {
    const choix = choisis.get(avion.id);
    const retenue = choix?.candidat;
    const explication = {
      pistes_connues: pistes.length,
      pistes_atteignables: candidats.length,
      protege: protege?.id ?? null,
      retenue: retenue && {effectif: retenue.effectif, delai: retenue.delai, score: retenue.effectif, deja_affectes: choix.deja_affectes},
      alternatives: candidats.filter((cand) => cand !== retenue).slice(0, 3).map((cand) => ({effectif: cand.effectif, delai: cand.delai, score: cand.effectif})),
    };
    return {avion, point: retenue ? retenue.point : null, explication};
  });
}
