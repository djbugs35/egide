import {test} from "node:test";
import assert from "node:assert/strict";
import {creer_hasard, melanger} from "../src/moteur/hasard.js";
import {resumer} from "../src/moteur/statistiques.js";
import {delai_interception as delai} from "../algos/global/allocation/densite_pistes.js";
import {allouer as proteger} from "../algos/global/allocation/protection_zone.js";
import {OUTILS} from "../src/moteur/outils.js";
import {repartir_drones} from "../src/moteur/menace.js";
import {scenario} from "./aide_scenario.js";

test("hasard : une même graine rejoue la même suite", () => {
  const a = creer_hasard(7), b = creer_hasard(7);
  assert.deepEqual([a.uniforme(), a.uniforme(), a.entier(10)], [b.uniforme(), b.uniforme(), b.entier(10)]);
});
test("hasard : moyenne d'une loi uniforme proche de 1/2", () => {
  const hasard = creer_hasard(1);
  const tirages = Array.from({length: 20_000}, () => hasard.uniforme());
  assert.ok(Math.abs(resumer(tirages).moyenne - 0.5) < 0.01);
});
test("melanger : permutation des mêmes éléments", () => {
  assert.deepEqual(melanger([1, 2, 3, 4, 5], creer_hasard(3)).sort(), [1, 2, 3, 4, 5]);
});

test("statistiques : moyenne, écart-type et IC à 95 %", () => {
  const resume = resumer([1, 2, 3]);
  assert.equal(resume.moyenne, 2);
  assert.equal(resume.ecart_type, 1);
  assert.ok(Math.abs(resume.ic95 - 1.96 / Math.sqrt(3)) < 1e-12);
});

test("répartition : au plus la concentration maximale par cible, en ceil(n / c) groupes", () => {
  const s = scenario({"rouge.concentration_max": 300});
  const cibles = repartir_drones(s.rouge, creer_hasard(1), s.theatre.cibles_nombre);
  const parCible = Object.values(Object.groupBy(cibles, (c) => c)).map((groupe) => groupe.length);
  assert.equal(parCible.length, 4);
  assert.ok(parCible.every((n) => n <= 300));
});

const DRONE_DE_FACE = {position: {x: 50_000, y: 0, z: 0}, vitesse: {x: -222.222, y: 0, z: 0}};
test("délai d'interception : drone de face à 50 km, rapprochement à 361 m/s, portée 8 km → 116 s", () => {
  assert.ok(Math.abs(delai({x: 0, y: 0, z: 0}, DRONE_DE_FACE, 138.889, 8_000, OUTILS) - 42_000 / 361.111) < 0.01);
});
test("délai d'interception : invariant par rotation du repère 3D", () => {
  const c = Math.SQRT1_2;
  const tourne = {position: {x: 0, y: 50_000 * c, z: 50_000 * c}, vitesse: {x: 0, y: -222.222 * c, z: -222.222 * c}};
  assert.ok(Math.abs(delai({x: 0, y: 0, z: 0}, tourne, 138.889, 8_000, OUTILS) - 42_000 / 361.111) < 0.01);
});
test("délai d'interception : nul quand le drone est déjà à portée", () => {
  const drone = {position: {x: 5_000, y: 0, z: 1_000}, vitesse: {x: 222, y: 0, z: 0}};
  assert.equal(delai({x: 0, y: 0, z: 0}, drone, 138.889, 8_000, OUTILS), 0);
});
test("délai d'interception : impossible quand le drone, plus rapide, s'éloigne", () => {
  const drone = {position: {x: 50_000, y: 0, z: 0}, vitesse: {x: 222.222, y: 0, z: 0}};
  assert.equal(delai({x: 0, y: 0, z: 0}, drone, 138.889, 8_000, OUTILS), null);
});

// Scène de protection de zone : C2 à (47, 2,5) ; avion en orbite à 10 km à l'est, altitude 1 000 m ; drones à
// 40 km au nord du C2, 800 km/h. La piste porte le drone avec son effectif (format de pistage/cellules).
const GEO_C2 = OUTILS.geo_deg(47, 2.5);
const ECEF_C2 = OUTILS.vers_ecef(GEO_C2);
const GEO_ORBITE = OUTILS.direct(GEO_C2, Math.PI / 2, 10_000);
GEO_ORBITE.alt = 1_000;
const AVION_PROTECTION = {
  geo: GEO_ORBITE,
  ecef: OUTILS.vers_ecef(GEO_ORBITE),
  orbite: GEO_ORBITE,
  groupe: {vitesse_mise_a_poste: 150, altitude: 1_000, arme: {portee: 30_000}},
};
const CTX_C2 = {centres: [{id: "conduite", geo: GEO_C2}], rayon_protection: 15_000};
const vers = (de, but, vitesse) => {
  const v = OUTILS.soustraire(but, de);
  return OUTILS.ajouter({x: 0, y: 0, z: 0}, v, vitesse / OUTILS.norme(v));
};
const pisteVers = (azimut, butEcef) => {
  const geo = OUTILS.direct(GEO_C2, azimut, 40_000);
  const ecef = OUTILS.vers_ecef(geo);
  return {drone: {geo, ecef, vitesse: vers(ecef, butEcef, 222.2)}, effectif: 10};
};
test("protection de zone : un drone qui s'éloigne du C2 ne le menace pas, l'avion tient sa position", () => {
  const loin = OUTILS.direct(GEO_C2, 0, 80_000);
  const [r] = proteger([AVION_PROTECTION], [pisteVers(0, OUTILS.vers_ecef(loin))], OUTILS, CTX_C2);
  assert.equal(r.point, null);
  assert.equal(r.explication.protege, "conduite");
  assert.equal(r.explication.pistes_atteignables, 0);
});
test("protection de zone : un drone qui file sur le C2 déclenche l'interception dans l'horizon", () => {
  const [r] = proteger([AVION_PROTECTION], [pisteVers(0, ECEF_C2)], OUTILS, CTX_C2);
  assert.ok(r.point, "un point d'interception est affecté");
  assert.equal(r.point.alt, 1_000);
  assert.ok(r.explication.retenue.delai > 0 && r.explication.retenue.delai < 900);
});
test("protection de zone : l'avion protège le C2 le plus proche de son orbite", () => {
  // Un deuxième C2 à 8 km à l'est de l'orbite : l'avion le protège, plus proche que le C2 d'origine (10 km).
  const ctx = {centres: [{id: "conduite", geo: GEO_C2}, {id: "centre:0", geo: OUTILS.direct(GEO_ORBITE, Math.PI / 2, 8_000)}], rayon_protection: 15_000};
  const [r] = proteger([AVION_PROTECTION], [pisteVers(0, ECEF_C2)], OUTILS, ctx);
  assert.equal(r.explication.protege, "centre:0");
  // Le drone file sur l'autre C2, à ≈ 18 km du C2 protégé : au-delà du rayon, pas de départ.
  assert.equal(r.point, null);
});
test("protection de zone : une cible plus proche de l'orbite devient le point protégé", () => {
  // Une cible à 6 km au nord de l'orbite, plus proche que le C2 (10 km à l'ouest).
  const geoCible = OUTILS.direct(GEO_ORBITE, 0, 6_000);
  const ctx = {...CTX_C2, cibles: [{id: "cible:0", geo: geoCible}]};
  const ecefCible = OUTILS.vers_ecef(geoCible);
  const debut = OUTILS.direct(geoCible, 0, 40_000);
  const ecefDebut = OUTILS.vers_ecef(debut);
  const [r] = proteger([AVION_PROTECTION], [{drone: {geo: debut, ecef: ecefDebut, vitesse: vers(ecefDebut, ecefCible, 222.2)}, effectif: 10}], OUTILS, ctx);
  assert.equal(r.explication.protege, "cible:0");
  assert.ok(r.point, "une menace contre la cible déclenche l'interception");
  assert.ok(r.explication.retenue.delai > 0 && r.explication.retenue.delai < 900);
  // Le même drone s'éloignant de la cible : aucune menace, l'avion tient sa position.
  const loin = OUTILS.vers_ecef(OUTILS.direct(geoCible, 0, 80_000));
  const [r2] = proteger([AVION_PROTECTION], [{drone: {geo: debut, ecef: ecefDebut, vitesse: vers(ecefDebut, loin, 222.2)}, effectif: 10}], OUTILS, ctx);
  assert.equal(r2.point, null);
  assert.equal(r2.explication.protege, "cible:0");
});
// Deuxième avion de la scène : orbite à 30 km à l'ouest du C2, plus loin que l'avion d'origine (10 km à l'est).
const GEO_ORBITE_LOIN = OUTILS.direct(GEO_C2, (3 * Math.PI) / 2, 30_000);
GEO_ORBITE_LOIN.alt = 1_000;
const AVION_PROTECTION_LOIN = {
  id: 1,
  geo: GEO_ORBITE_LOIN,
  ecef: OUTILS.vers_ecef(GEO_ORBITE_LOIN),
  orbite: GEO_ORBITE_LOIN,
  groupe: {vitesse_mise_a_poste: 150, altitude: 1_000, arme: {portee: 30_000}},
};
test("protection de zone : déconfliction — deux pistes menaçantes, deux avions, chacun sa piste", () => {
  // p2 est plus proche du C2 (30 km contre 40) : son approche est nettement plus urgente, l'ordre est déterministe.
  const debut2 = OUTILS.direct(GEO_C2, Math.PI / 2, 30_000);
  const ecefDebut2 = OUTILS.vers_ecef(debut2);
  const [p1, p2] = [{...pisteVers(0, ECEF_C2), effectif: 10}, {drone: {geo: debut2, ecef: ecefDebut2, vitesse: vers(ecefDebut2, ECEF_C2, 222.2)}, effectif: 30}];
  const [r1, r2] = proteger([{...AVION_PROTECTION, id: 0}, AVION_PROTECTION_LOIN], [p1, p2], OUTILS, CTX_C2);
  assert.ok(r1.point && r2.point, "les deux pistes sont interceptées, chacune par un avion");
  assert.equal(new Set([r1.explication.retenue.effectif, r2.explication.retenue.effectif]).size, 2, "aucune piste n'est doublement affectée");
  assert.equal(r1.explication.retenue.effectif, 30, "l'avion le plus proche prend d'abord la menace la plus forte");
});
test("protection de zone : déconfliction — une seule piste menaçante, un avion part, l'autre tient", () => {
  const [r1, r2] = proteger([{...AVION_PROTECTION, id: 0}, AVION_PROTECTION_LOIN], [pisteVers(0, ECEF_C2)], OUTILS, CTX_C2);
  assert.ok(r1.point, "l'avion le plus proche intercepte la piste");
  assert.equal(r2.point, null, "l'autre avion tient sa position");
  assert.equal(r2.explication.pistes_atteignables, 1, "la piste lui est atteignable, mais elle est prise");
  assert.equal(r2.explication.retenue, undefined);
});
