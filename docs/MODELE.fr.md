# Modèle mathématique d'Égide

*[English](MODELE.md) · Français*

Référence de toutes les formules codées. Le code cite le paragraphe (`MODELE § 3.4`) ; une hypothèse
entre ici avant d'entrer dans le code. Unités SI dans les équations ; g = 9,806 65 m/s².

## 1 · Repère et scénario
- Territoire : disque de rayon R ; cibles fixes réparties dans le disque.
- Drones : vitesse constante v_d, altitude h_d, trajectoire inconnue du défenseur jusqu'à détection.
- Le défenseur connaît la position des drones dès qu'ils entrent en couverture radar (§ 2), sans
  connaître leur destination.

## 2 · Détection : horizon radar
Portée géométrique entre une antenne à h_r et une cible à h_d (atmosphère standard, rayon terrestre
effectif 4/3) :

  d_h = √(2 k R_T) · (√h_r + √h_d) ≈ 4,12 km · (√h_r[m] + √h_d[m])

Portée de détection : d_det = min(d_h, portée instrumentée). Exemple : 20 m / 100 m → ≈ 60 km.

## 3 · Avions : mise à poste
### 3.1 Virage
Rayon en palier au facteur de charge n : r = v² / (g √(n² − 1)). Demi-tour : t = π r / v.
À 500 km/h et 5 g : r ≈ 400 m, t ≈ 9 s — négligeable devant les délais du § 3.2.

### 3.2 Délai disponible
Un drone détecté à d_det de la frontière (§ 2) et intercepté à la profondeur p dans la zone
(clé `interception_profondeur_km`) laisse :

  t = (d_det + p) / v_d − t_réaction

### 3.3 Portée de mise à poste
Un avion ne poursuit pas (v_a < v_d) : il doit se placer sur la route avant le passage. Il peut agir sur
tout point à moins de ρ = v_a · t + r_arme de sa position au moment de l'ordre.

### 3.4 Avions concentrables
Hypothèse : N avions répartis uniformément sur le disque de rayon R (orbites jointives). Le nombre
d'avions pouvant atteindre un point donné est en moyenne :

  k = N · min(1, (ρ / R)²)

C'est un majorant pour un point proche du bord (une partie du disque de rayon ρ sort de la zone).

### 3.5 Vitesse minimale de mise à poste
Inversion de § 3.4 pour garantir k avions sur une route quelconque :

  v_min = (R √(k / N) − r_arme) / t,   ramenée à 0 si négative, infinie si k > N.

## 4 · Engagement air-air
### 4.1 Fenêtre de tir
Pendant un passage face à face, un avion dispose d'une fenêtre T_f = 2 r_arme / (v_d + v_e), où v_e est
sa **vitesse d'engagement** (une fois à poste), distincte de la vitesse de mise à poste v_a du § 3.
Sans cette distinction, accélérer la mise à poste raccourcirait la fenêtre et ferait paradoxalement
remonter le besoin en postes sol au-delà de 600 km/h.
### 4.2 Tirs utiles par passage
- Laser : n_L = min(emport, ⌊T_f / t_désignation⌋) — un tir attend l'impact du précédent.
- IR : n_IR = min(emport, ⌊T_f / t_cadence⌋).
### 4.3 Destructions attendues
E = n · Pk ; un drone reçoit au plus un tir à la fois (pas de double tir dans ce modèle de base).

## 5 · Défense sol (sans avions)
Un poste réalise e engagements utiles par passage de vague dans sa bulle.
- Tirs nécessaires pour n drones visant une cible : n / Pk.
- Postes nécessaires par cible : P = ⌈ n / (Pk · e) ⌉ ; total = somme sur les cibles.
- Dimensionnement robuste : n = concentration maximale que l'attaquant peut porter sur une cible
  inconnue, et non n_total / nombre_de_cibles.

## 6 · Attrition multicouche (approximation analytique)
Survivants après les couches successives i : S_{i+1} = S_i − min(S_i, capacité_i · Pk_i).
### 6.1 Partage des avions entre groupes et pré-attrition
Pour porter c drones sur une cible, l'essaim forme G = min(cibles, ⌈n_total / c⌉) groupes simultanés.
Les avions se partagent entre eux : un groupe reçoit A = min(k, N / G) avions (k du § 3.4).
Pré-attrition d'un groupe : A · E (E du § 4.3, un seul passage par avion). Chaque cible est
dimensionnée pour c drones moins cette pré-attrition, car on ignore laquelle sera visée.

La simulation (étape 2) remplace cette approximation et doit la retrouver quand l'essaim est
uniformément réparti.

### 6.2 Leurres
En plus de l'essaim, `rouge.leurres_nombre` drones peuvent être envoyés comme leurres (dummies) : sans charge
d'attaque et sans jamais être redirigés. Ils sont **dans l'essaim de base** — même répartition sur les cibles, même
tactique, mêmes points de départ — et **suivent le plan de vol** de leur cible. Sans plan dessiné, ce plan est la
route vers la cible : ils la suivent, puis, sans frapper, **poursuivent en ligne droite** (cap de vol courant) au-delà,
jusqu'à sortir du théâtre. **Avec un plan de vol dessiné** (`rouge.plan_de_vol`), ils suivent les points de passage
**sans rejoindre la cible** : après le dernier point, ils poursuivent en ligne droite, jusqu'à sortir du théâtre. Ils
sont détectés et abattus comme les drones. À la fin de leur route, ils comptent comme `leurres_parvenus`, ne comptent
pas de fuite et ne signalent pas de brèche à l'essaim réactif. Leur seul effet est de distraire la défense et de lui
faire consommer des munitions (`leurres_detruits`, `leurres_parvenus` au bilan).

## 7 · Limites connues
- Couverture radar sans relief : continue le long de la frontière, à l'horizon du § 2 (le relief arrive au jalon 2).
- Pas de contre-mesures, pas de leurres, pas de manœuvre d'évitement des drones.
- Radar parfait dans sa couverture (pas de fausse alarme ni de perte de piste).
- Pas de rechargement des avions pendant le raid.

## 8 · Simulation multi-agents (étape 2, `src/moteur/`)
### 8.1 Temps et hasard
Pas fixe `simulation_pas_s` (0,5 s). Tout tirage passe par un générateur à graine (`hasard.js`) : une graine
rejoue un raid à l'identique. Une campagne (`src/campagne.js`) enchaîne les graines `graine`, `graine + 1`, …
et résume chaque grandeur par sa moyenne et son intervalle de confiance à 95 % (1,96 σ / √N).

### 8.2 Menace
Répartition sur les cibles : § 6.1 (G groupes de taille égale, cibles tirées au hasard). Les drones naissent
20 km avant la couverture radar et volent à vitesse constante ; ils ne réagissent à la défense que si le scénario
leur donne un algorithme de réaction (`rouge.reaction`, § 22).
- `direct` : chaque groupe arrive d'un cap tiré au hasard, en vague serrée (±1 km), et va droit sur sa cible.
- `disperse` : chaque drone a son propre cap et part à un instant tiré dans `drones_etalement_s`.
- `fourmi` : tout l'essaim entre par un même cap, en colonne de 4 km sur `fourmi_largeur_couloir_km`, jusqu'au
  point d'éclatement à `fourmi_eclatement_rayon_km` du centre, puis chaque drone rejoint sa cible.

Un drone qui atteint sa cible la frappe (fuite) ; il n'y a pas de rayon létal autour de la cible.

### 8.3 Détection et planification
Un drone est vu dès qu'il entre dans le disque de rayon R + d_det (§ 2) ; il n'est utilisable par la conduite
qu'après `delai_reaction_s`. Toutes les `avions_pas_decision_s`, la conduite :
1. regroupe les drones vus en pistes (cellules de 5 km), chacune pondérée par son effectif ;
2. extrapole chaque piste en ligne droite — elle ignore la destination et le point d'éclatement ;
3. pour chaque avion libre (armé, sans drone en approche), calcule le plus petit délai t tel que
   |D + V t| ≤ v_a t + r_arme (racine du trinôme, `delai_interception`), dans un horizon de 15 min ;
4. envoie l'avion au point extrapolé qui maximise effectif / (1 + avions déjà envoyés dans la même cellule).

L'affectation du point 4 est l'algorithme de scénario `conduite.allocation` (§ 10) : par défaut la densité des pistes
décrite ci-dessus ; `plus_proche` envoie chaque avion sur sa piste la plus proche ; `protection_zone` fait protéger à
chaque avion le C2 ou la cible la plus proche de son orbite : il tient sa position tant qu'aucune piste ne menace ce
point — son extrapolation rectiligne passe à moins de `conduite.rayon_protection_km` (défaut 15 km) et dans
l'horizon de 15 min — et part alors intercepter la menace dont l'approche la plus proche du point protégé est la plus
proche dans le temps (hypothèses : extrapolation rectiligne dans le plan ECEF ; le CDC visé par l'essaim compte une
seule fois, comme C2 ; déconfliction au sein du centre : une piste n'est affectée qu'à un seul avion par point
protégé, dans l'ordre d'urgence ; pas de déconfliction entre centres, l'algorithme ne voit que les avions de son
centre). Pour cette allocation seulement, la carte trace le rayon en pointillés autour de chaque C2 en
service et de chaque cible, avec sa valeur en kilomètres (2D et 3D).

### 8.4 Mouvement des avions
Mise à poste à `avions_vitesse_kmh` (ligne droite ; le virage, § 3.1, est négligé). Dès qu'un drone se
rapproche à moins de 3 portées d'arme, l'avion passe en engagement et vole vers lui à
`avions_vitesse_engagement_kmh`. Sans cible restante, il se replanifie ou revient à son orbite.
Vol en paire optionnel (`avions[].paires`) : dans un groupe, les avions partent deux par deux d'un même point
nominal, décalés latéralement de `avions[].ecart_paire_km` (défaut 1 km) ; le point de poste est décalé de la même
quantité, perpendiculairement à la route, pour que la paire transite sur des géodésiques quasi parallèles
(hypothèse simplificatrice : l'écart latéral est constant sur le transit). Une orbite dessinée dans l'éditeur n'est
pas déplacée ; son compagnon prend tout l'écart.
Zones de tir amies optionnelles (`conduite.avions_hors_zones_tir`, éteint) : la zone de tir de chaque cible —
l'enveloppe d'engagement de ses postes et batteries sol en service — forme un cercle interdit pour les avions (type
« avion », les drones défensifs en sont exclus). Le point de
poste est repoussé juste hors des cercles (marge de 500 m) et le transit reçoit un point de contournement pour
chaque cercle que la branche traverse, à 1,3 × son rayon, avec la même projection plane locale que le détour de
l'essaim (§ 22.3). Seuls la mise à poste et son transit sont contraints : le retour à l'orbite vole direct et la
poursuite d'engagement chasse la menace (hypothèse simplificatrice : un point de contournement peut se trouver
dans un autre cercle seulement si les deux cercles se chevauchent).

### 8.5 Tirs
- Air : sur le drone non visé le plus proche à portée. Laser : impact après `laser_duree_designation_s`, l'avion
  ne tire pas entre-temps. IR : impact après le vol de la roquette (700 m/s), tir suivant après `ir_cadence_s`.
  Un drone visé n'est pas visé une seconde fois avant l'impact.
- Sol : postes sur les cibles, stock partagé à parts égales ; tir sur le drone le plus proche dans la bulle,
  résultat immédiat ; cadence = (r_sol / v_d) / e, pour réaliser les e engagements du § 5 pendant la traversée.

### 8.6 Écart attendu avec les formules fermées
Le pas discret place un tir à l'entrée de la bulle et un à l'arrivée sur la cible : un poste réalise 8 à 9 tirs
là où le § 5 en compte 8. Les tests d'acceptation (`tests/simulation.test.js`) vérifient cette fourchette et
que les destructions valent tirs × Pk à l'intervalle de confiance près.

## 9 · Géodésie et scénario v2 (jalon 0)
### 9.1 Scénario v2 et catalogue
Un scénario (`scenarios/*.json`, format 2) cite ses unités par identifiant ; chaque unité est un fichier de
`unites/` (public, notionnel) ou de `prive/unites/` (hors git, identifiant préfixé `prive/`). Une unité hérite des
clés de son parent (`herite_de`) ; toute clé porte sa phrase d'aide chez elle ou chez un ancêtre. Le scénario peut
remplacer une valeur d'unité (`surcharges`, `surcharges_emport`). La résolution rend un scénario en SI où chaque groupe
porte ses propres paramètres : la flotte peut être hétérogène. Toute valeur se modifie par son chemin
(`bleu.avions.1.nombre`, `rouge.surcharges.vitesse_kmh`), que ce soit dans l'interface, un balayage ou la ligne de commande.
Un scénario v1 (clés plates de la v0.1) est migré à la lecture ; la migration est vérifiée par les tests.

### 9.2 Ellipsoïde et repères
WGS84 : a = 6 378 137 m, f = 1/298,257 223 563. Une position est (φ, λ, h) en radians et mètres ; sa position
géocentrique (ECEF) est gardée en cache. Deux distances, chacune à sa place :
- **oblique** (ligne droite ECEF) pour tout ce que mesure un capteur ou ce que couvre une arme : portées, bulles sol ;
- **géodésique** (Vincenty, sur l'ellipsoïde) pour la couverture radar autour du centre et le placement des entités.

Vincenty est vérifié sur les exemples publiés de GeographicLib (JFK → Heathrow, Wellington → Salamanque, ce dernier
presque antipodal) à mieux que le millimètre. La méthode ne converge pas pour des points exactement antipodaux : elle
lève alors une erreur plutôt que de rendre une valeur fausse.

### 9.3 Mouvement à altitude constante
À chaque pas, la direction du but est recalculée dans le plan tangent local (Est, Nord, Haut) et le mobile avance de
v·Δt horizontalement, par les rayons de courbure méridien M et normal N :
Δφ = Δn / (M + h), Δλ = Δe / ((N + h) cos φ). Recalculer la direction à chaque pas fait suivre la géodésique : sur
100 km par pas de 111 m, la longueur parcourue diffère de la géodésique de moins de 10 m (test).

### 9.4 Interception en trois dimensions
Le trinôme du § 8.3 se résout en ECEF, vecteurs à trois composantes. L'extrapolation rectiligne d'une piste suit la
corde et passe sous la surface d'environ d²/8R (≈ 785 m à 200 km) : on ne garde que la latitude et la longitude du
point extrapolé, et l'avion y vole à l'altitude de son groupe. Les portées d'arme sont des distances obliques : un avion
à 1 000 m atteint un drone à 100 m jusqu'à √(8² − 0,9²) ≈ 7,95 km de distance au sol.

### 9.5 Index spatial
Cases cubiques de 12 km en ECEF, sans singularité aux pôles ni à l'antiméridien. Une recherche parcourt les cases du
cube englobant, ou les cases occupées quand elles sont moins nombreuses. 12 km est le compromis mesuré entre essaim
compact et essaim dispersé ; la taille des cases ne change aucun résultat, seulement le temps de calcul.

### 9.6 Équivalence avec la v0.1
Le moteur plan de la v0.1 a été figé en statistiques (`tests/references_v01.json`, 20 raids par tactique). Le moteur
géodésique doit les retrouver à moins de 3 σ sur l'écart des moyennes des frappes et des destructions air et sol
(`tests/equivalence_v01.test.js`), alors que la géométrie diffère (ellipsoïde, avions à 1 000 m, azimuts comptés depuis
le nord). Les graines étant fixées, ce test est déterministe.

### 9.7 Affichage
Le scope projette les positions en azimutale équidistante sphérique autour du centre (rayon moyen 6 371 008,8 m) :
les distances au centre sont exactes à 0,5 % près jusqu'à 300 km, et les anneaux restent des cercles. Cette projection
ne sert qu'à l'affichage ; aucun calcul du moteur ne l'utilise.

## 10 · Registre d'algorithmes (jalon 1)
### 10.1 Principe
Le moteur orchestre (ordre des étapes, index spatial, tirage du Pk, journal) ; chaque décision est confiée à un
algorithme désigné par une unité (`algos` du fichier d'unité, fusionné rôle par rôle avec ses ancêtres) ou par le
scénario (`rouge.tactique`, `bleu.conduite.pistage`, `bleu.conduite.allocation`). Un algorithme est un module ES de
`algos/global/<rôle>/` ou `algos/unites/…`, ou de `prive/algos/…` (identifiant préfixé `prive/`).

### 10.2 Contrat d'un algorithme
- Il exporte `meta` : rôle, nom, fidélité, description, équations, hypothèses, domaine de validité, références (au
  moins une) et paramètres lus (clé SI, unité, aide).
- Il exporte les fonctions de son rôle (`src/moteur/algos.js`, `ROLES`).
- Il n'importe rien et n'appelle ni hasard global, ni horloge, ni réseau : géodésie et générateur à graine lui sont
  passés en arguments. Il est donc pur, déterministe, et indépendant de son dossier.

| Rôle | Porté par | Fonctions |
|---|---|---|
| comportement | scénario (`rouge.tactique`) | `planifier_drone(contexte, cible, hasard, outils)` |
| mouvement | unité (drone, avion) | `avancer(mobile, route, distance, outils)` |
| detection | unité (radar) | `preparer(scenario, radar, outils)`, `detecte(etat, drone, outils)` |
| pistage | scénario (`bleu.conduite.pistage`) | `pister(drones, outils)` |
| allocation | scénario (`bleu.conduite.allocation`) | `allouer(avions, pistes, outils, contexte)` |
| tir | unité (arme) | `planifier_tir(arme, distance)` |
| tir_sol | unité (poste) | `cadence(poste, vitesse_cible)` |

### 10.3 Preuve du portage
Les huit algorithmes de `algos/global/` sont le comportement du jalon 0 sorti du moteur. Quatre raids de référence
(trois tactiques, plus un petit raid à cheval sur l'antiméridien) rendent exactement les bilans du jalon 0
(`tests/portage_j0.test.js`).

### 10.4 Conformité automatique
`tests/conformite.test.js` s'applique à tout fichier déposé, public ou privé, sans test écrit à la main : fiche
complète, rangement sous le bon rôle, aucune dépendance cachée, algorithmes cités existants et du bon rôle,
paramètres lus présents dans l'unité, déterminisme et invariants par rôle (un mouvement ne va jamais plus loin que
demandé ni ne change d'altitude ; un pistage compte chaque drone dans une seule piste ; un comportement mène chaque
drone sur sa cible). Les index `unites/index.json` et `algos/index.json` sont régénérés par `node outils/indexer.js`.

## 11 · Fond de carte (jalon 2)
La carte n'entre dans aucun calcul : elle sert de fond à l'affichage. Le moteur garde sa géodésie (§ 9) ; le scope se
dessine sur un canevas transparent posé sur la carte MapLibre, chaque position géographique passant par la projection
de la carte (`src/vue/ecran.js`). Anneaux, frontière, couverture et bulles sont tracés en polygones géodésiques
(sommets calculés par Vincenty direct), donc justes sur toute projection : Mercator, globe, vue inclinée.
La barre d'échelle donne la taille au sol d'un pixel au centre de la vue ; en vue inclinée ou sur le globe, elle ne
vaut que près du centre.

Les sources (fonds, relief, bâtiments) sont des fichiers de `cartes/` au format de `cartes/_format.json`, chacun avec
son attribution et ses conditions d'usage ; la conformité vérifie leurs clés et la présence de l'attribution.

## 12 · Éditeur et plan de vol (jalon 3)

**Gestes de préparation.** Glisser le fond déplace la carte, Maj+glisser trace le cadre de sélection. Un outil de pose agit au relâchement,
si la souris n'a pas bougé : on peut donc déplacer la carte sans quitter l'outil, et glisser une unité la déplace même outil armé. Au même point, une unité passe avant le milieu d'une liaison. Si plusieurs unités se recouvrent à l'écran (moins de 6 px d'écart), un clic sans mouvement, à la sélection, à la liaison ou à l'effacement, ouvre la liste pour désigner la bonne ; le glisser prend la plus proche du curseur. Le clic droit quitte l'outil en cours ; il n'envoie la
sélection qu'en cours de raid (mode ordres). Pendant la préparation, le raid n'est pas simulé à chaque geste : seul le monde à t = 0 est
reconstruit, et la simulation complète a lieu en quittant l'éditeur. Ces choix ne touchent que l'interface, pas les résultats.

**Taille des symboles.** Au-delà de 1 km par pixel, les symboles se réduisent en puissance 3/4 de l'échelle, jusqu'à 30 % ; sous 50 %, les noms, les latences des liaisons actives et les badges de groupe s'effacent, les liens rompus et les frappes restent écrits. Le survol et la fiche donnent toujours les valeurs. Cela ne touche que l'affichage.
### 12.1 Positions placées
Le scénario peut fixer des cibles (`theatre.cibles_placees`) et des orbites d'avions (`bleu.avions[].orbites_placees`)
en {lat_deg, lon_deg}. Les éléments placés passent d'abord ; le complément jusqu'au nombre demandé est tiré au hasard
comme avant (§ 8). Le nombre de cibles ne descend jamais sous le nombre de cibles placées.

### 12.2 Gestes de l'éditeur
Chaque geste devient des modifications par chemin du scénario (`src/vue/edition.js`, pur et testé), exactement comme
un curseur : l'annulation, l'export, les réglages enregistrés et la reproductibilité par la graine valent donc pour
l'édition. Déplacer un élément fige toutes les cibles, ou toutes les orbites de son groupe : rien d'autre ne bouge à
la relecture. Un déplacement est une translation géodésique : chaque élément garde sa distance et son azimut par
rapport au point de référence (barycentre de la sélection pour l'envoi au clic droit), donc la formation est conservée.

### 12.3 Comportement « plan de vol »
L'essaim suit les points de passage dessinés, en colonne de largeur `fourmi_largeur_couloir_km` et de 4 km de
profondeur ; chaque drone garde son décalage latéral, mesuré perpendiculairement au tronçon, à chaque point. Après le
dernier point, il rejoint sa cible. Le premier point est le départ : s'il est dans la couverture radar, l'essaim est vu
d'emblée.

### 12.4 Ordres en cours de raid
En pause à l'instant t, l'éditeur passe en mode ordres : on sélectionne des avions et on les envoie à un point. L'ordre
est enregistré dans le scénario (`bleu.ordres` : instant, numéros d'avions, point), puis le raid est recalculé depuis
le début et rejoué jusqu'à t. Au premier pas où l'instant de l'ordre est atteint, les avions cités encore armés passent
en ralliement vers le point, à leur altitude ; la conduite ne les réaffecte plus avant leur arrivée, mais ils engagent
toujours un drone qui les approche, puis reprennent leur route. Arrivés, ils redeviennent libres. Comme toute
modification, l'ordre se rejoue à l'identique avec la même graine.

### 12.5 Zones
Une zone est un polygone de sommets géographiques. Une zone « protégée » compte, toutes les 2 s, les drones actifs qui
s'y trouvent (chaque drone une seule fois) : c'est le nombre d'incursions, ajouté au bilan quand le scénario a des zones.
L'appartenance se teste dans le plan tangent au barycentre de la zone (lancer de rayon), ce qui reste juste pour des
zones de quelques centaines de km. Une zone « annotation » ne sert qu'à l'affichage.

### 12.6 Vue en profil
Le plan de vol est échantillonné tous les km le long des géodésiques (600 échantillons au plus) ; sous chaque
échantillon, l'altitude du relief est lue dans les tuiles terrarium de `cartes/relief/` au zoom 10 (environ 150 m par
pixel) : altitude = R × 256 + V + B / 256 − 32 768. Le profil trace l'altitude de vol de l'essaim au-dessus du relief.
Sans réseau, il se replie sur l'altitude de vol seule. Le moteur, lui, ne tient pas encore compte du relief.

## 13 · Physique expliquée (jalon 4)
### 13.1 Fiches
Chaque unité et chaque algorithme a sa fiche dans l'explorateur (`catalogue.html`) : niveau de fidélité, équations,
hypothèses, domaine de validité, sources ou références, paramètres (avec, pour une unité, l'ancêtre qui fixe chaque
valeur), lien vers le fichier de code ou de données, et ce qui l'utilise. Les fiches sont tirées des fichiers eux-mêmes
(`meta` des algorithmes, `_aide` et `sources` des unités) : elles ne peuvent pas diverger du code.

### 13.2 Inspecteur « pourquoi »
Un clic sur une entité ouvre son inspection, mise à jour en direct :
- avion : état, position, vitesse, munitions, et la dernière décision de la conduite — piste retenue, score
  effectif / (1 + avions déjà envoyés), délai d'interception, pistes connues et atteignables, trois meilleures
  alternatives écartées. L'algorithme d'allocation rend cette explication avec sa décision, sans la modifier (les
  bilans de référence restent exacts, `tests/portage_j0.test.js`) ;
- drone : état, détection, distance et temps restants, chaque tir subi avec son Pk et son issue, et la probabilité de
  survivre à ces tirs, Π(1 − Pk) ;
- cible : postes, munitions, frappes, et la cadence de tir déduite du § 5.

### 13.3 Preuve des renvois
Le code renvoie au modèle par « MODELE § x » ; `tests/conformite.test.js` vérifie que chaque renvoi du code, des
algorithmes et des analyses désigne une section existante de ce document.

## 14 · Outils de preuve (jalon 5)
### 14.1 Empreinte de reproductibilité
Un résultat n'a de valeur que si on peut le refaire. Chaque résultat des outils de preuve porte une empreinte :
SHA-256 de quatre parties, chacune hachée à part pour dire ce qui a changé entre deux résultats :
- `scenario` : le scénario v2 complet, en JSON canonique (clés triées, blocs `_aide` retirés) ;
- `unites` : les fichiers d'unités chargés, bases et emports compris ;
- `algos` : pour chaque algorithme que le scénario fait tourner, sa fiche `meta` et le code de chacune de ses fonctions ;
- `moteur` : le code de `src/moteur/`.

Le hasard ne dépend que de la graine (§ 8.1, mulberry32) : deux résultats de même empreinte, mêmes graines et mêmes
tirages sont identiques au bit près. Le résultat porte aussi ses écarts au scénario de référence, chemin par chemin.

### 14.2 Convergence en pas de temps
Le moteur avance par pas fixe Δt (0,5 s par défaut : 111 m pour un drone à 800 km/h). Un résultat ne doit pas dépendre
de ce choix. La campagne est rejouée à plusieurs pas, sur les mêmes graines, et chaque pas est comparé au plus fin
tirage par tirage : différence moyenne d̄, écart-type s_d, écart réduit apparié z = |d̄| / (s_d / √n). Un pas est
conforme si, pour chaque grandeur, z ≤ 3 (écart indiscernable du hasard) ou |d̄| ≤ 1 % de la valeur au pas fin
(écart réel mais négligeable : la durée du raid, par exemple, se mesure à un pas près).

### 14.3 Duel A/B à nombres aléatoires communs
Comparer deux variantes d'un scénario (une tactique contre une autre, 30 avions contre 40) sur les mêmes graines :
le tirage i de A et le tirage i de B partent de la même graine. Les différences sont alors appariées : leur variance
est Var(A) + Var(B) − 2 Cov(A, B), plus petite que celle de deux campagnes indépendantes dès que les deux variantes
réagissent dans le même sens au même hasard. Le gain des nombres communs, (Var A + Var B) / Var(B − A), dit combien de
tirages indépendants il faudrait de plus pour la même précision. Verdict : « B > A » ou « B < A » si z > 3,
« indiscernable » sinon. Un seul générateur sert tout le raid : dès que les variantes divergent, leurs tirages se
désynchronisent, et le gain baisse — il est mesuré, jamais supposé.

### 14.4 Criblage de sensibilité de Morris
Quels réglages pèsent vraiment sur une grandeur ? La méthode de Morris (Morris 1991 ; Campolongo, Cariboni et
Saltelli 2007) répond avec r (k + 1) évaluations pour k facteurs. Chaque facteur est ramené à [0, 1] sur sa plage
[min, max], sur une grille de p niveaux (p pair) ; le pas vaut Δ = p / (2(p − 1)). Une trajectoire part d'un point de
la moitié basse de la grille et augmente chaque facteur de Δ à son tour, dans un ordre tiré au hasard. L'effet
élémentaire du facteur i est EEᵢ = (y(x + Δᵢeᵢ) − y(x)) / Δᵢ, Δᵢ étant le pas réellement fait après arrondi d'un
facteur entier : il se lit comme la variation de la grandeur quand le facteur parcourt toute sa plage. Sur r
trajectoires :
- μ* = moyenne des |EEᵢ| : l'influence du facteur, qui sert au classement ;
- μ = moyenne des EEᵢ : le sens de l'effet ;
- σ = écart-type des EEᵢ : grand devant μ*, l'effet dépend des autres facteurs (non-linéarité, interactions).

Chaque point est la moyenne de quelques raids aux mêmes graines. Le bruit de Monte-Carlo d'un effet élémentaire est
estimé par 1,96 √2 σ̄_moyenne / Δ : un μ* en dessous ne se distingue pas du hasard. Morris classe ; une décomposition
de variance (Sobol) chiffrera ensuite la part de chaque facteur.

### 14.5 Dossier de preuve
`node src/preuve.js dossier` écrit un dossier Markdown : empreinte, écarts au scénario de référence, résultats avec
leur IC à 95 %, convergence en pas de temps, unités et algorithmes en jeu (fidélité, sources, hypothèses), limites
connues et commande pour le reproduire.

## 15 · Radars placés et réseau (jalon 6)
### 15.1 Disposition des radars
Deux dispositions, au choix du scénario (`bleu.radar.disposition`) :
- **frontière** (référence, § 2) : des radars jalonnent la frontière ; un drone est vu dès qu'il entre à moins de
  d = min(horizon radar, portée max) de la zone. Pour l'affichage et l'édition, cette couverture est matérialisée par
  n = ⌈2π R / (√3 d)⌉ radars (3 au moins) répartis sur le cercle de la zone : deux voisins sont à √3 d au plus l'un de
  l'autre, si bien que tout drone qui franchit la frontière passe à moins de d de l'un d'eux ;
- **sites** : chaque radar est placé sur la carte (`bleu.radar.sites`). Un drone est vu dès qu'il est dans la portée
  d'au moins un site, en distance oblique entre positions ECEF : ‖P_drone − P_site‖² ≤ d² + (h_drone − h_antenne)².
  Les drones apparaissent au-delà de la couverture la plus lointaine et, au moins, de la frontière.

Dans l'éditeur, déplacer, ajouter ou supprimer un radar fait passer le scénario en disposition « sites » en y
inscrivant la position de tous les radars affichés. La détection reste mémorisée : un drone vu une fois reste pisté.

### 15.2 Réseau d'information
Le réseau dit ce que la conduite sait et qui elle peut joindre (`bleu.reseau`). Ses nœuds : le centre de conduite
(« conduite », au centre du théâtre sauf position donnée), chaque radar (« radar:<i> », R<i+1>) et chaque groupe
d'avions (« avions:<g> »). Une liaison relie deux nœuds par un moyen du catalogue (`unites/liaisons/`) : famille
(filaire, radio, satellite, optique), latence de bout en bout λ, portée P et, pour les moyens à vue directe, une
hauteur d'antenne au sol h. La portée effective entre deux extrémités de hauteurs h₁ et h₂ vaut
P_eff = min(P, √(2 k R_T) (√h₁ + √h₂)), k = 4/3, pour un moyen à vue directe, P sinon.

- **Mode complet** (référence) : tout le monde parle avec tout le monde, sans délai. La conduite apprend chaque
  détection à l'instant même ; chaque avion est joignable. Les bilans sont ceux d'avant le réseau, à l'identique
  (`tests/portage_j0.test.js`).
- **Mode liaisons** : seules les liaisons listées portent l'information, dans les deux sens.
  - Les liaisons entre nœuds au sol sont actives si leurs extrémités sont à moins de P_eff ; la latence d'un radar
    jusqu'à la conduite est celle du plus court chemin par liaisons actives (relais possibles), infinie sans chemin.
  - Un drone vu par le radar i à l'instant t est connu de la conduite à t + λ_i ; un radar non relié voit pour
    rien. Le radar qui voit est désigné par l'algorithme de détection (`detecte_par`) ou, à défaut, est le plus proche.
  - Le délai de réaction de la conduite court à partir de l'instant où elle connaît le drone.
  - Un avion est joignable s'il est à portée d'au moins une liaison entre son groupe et un nœud au sol relié à la
    conduite, à l'altitude de l'avion. Un avion hors liaison n'est plus affecté : il finit sa mission en cours, puis
    reste où il est ; ses propres capteurs d'arme engagent toujours les drones qui passent à sa portée.

Dans l'éditeur, l'outil Liaison relie deux nœuds (radar, centre de conduite, avion pour son groupe) par le moyen
choisi ; depuis le réseau complet, la première liaison matérialise d'abord le réseau par défaut (chaque radar à la
conduite au fil, la conduite à chaque groupe par radio). « Réseau complet » y revient. Le centre de conduite se
déplace comme une unité. Limites de ce premier lot : la latence des ordres vers les avions, le débit, le brouillage
et les liaisons entre drones ne sont pas encore modélisés (docs/PLAN_V2.md, jalon 7).

### 15.3 Interface centrée sur la carte
La carte (ou le scope) occupe tout l'écran. Le reste flotte par-dessus et se replie : barre de tactique et d'édition
en haut, rail de panneaux à gauche (scénario, calques, balayage, profil, aide ; un à la fois, touches 1 à 5), bilan
compact en haut à droite avec ses détails repliés, inspecteur dessous, lecture en bas. Les **calques** affichent ou
masquent chaque famille d'entités (avions IR, avions laser, radars, couverture, bulles sol, drones détectés ou non,
plots, plan de vol, tirs, cibles, zones, anneaux) ; une entité masquée ne se survole, ne s'inspecte ni ne s'édite.
C'est un filtre d'affichage : la simulation n'en dépend pas.

### 15.4 Pannes, centre de conduite visé, vue du CDC
- **Latence des consignes** : une décision de la conduite, ou un ordre donné dans l'éditeur, part du centre de
  conduite et n'atteint l'avion qu'après la latence de son accès (§ 15.2) ; un avion injoignable ne la reçoit pas.
  Un ordre en route a priorité sur les décisions suivantes de la conduite.
- **Pannes datées** (`bleu.reseau.pannes`) : à l'instant t, un radar cesse de voir, une liaison cesse de porter
  l'information, ou le centre de conduite cesse de fonctionner (plus rien n'est connu, plus personne n'est affecté) ;
  une durée la rend temporaire, sinon elle est définitive. Le réseau est recalculé à chaque changement. Dans
  l'éditeur, en cours de raid, Suppr met hors service le radar, le CDC ou la liaison sélectionnés, à cet instant.
  Après la panne du CDC, un drone vu pendant la panne n'est connu qu'à son retour, s'il est encore vu.
- **Centre de conduite visé** (`bleu.reseau.conduite_ciblee`) : il devient une cible de plus de l'essaim, la
  dernière, défendue par des postes sol comme les autres ; à la première frappe, il est détruit pour de bon.
- **Vue du CDC** : l'écran ne montre que les drones que la conduite connaît, et les pistes de son algorithme de
  pistage ; la vérité terrain reste à un bouton (V). Les positions affichées sont les positions vraies des drones
  connus : le retard de mise à jour des pistes n'est pas encore représenté.

## 16 · Relief dans le moteur (jalon 2)
### 16.1 Terrain
Un terrain est une unité du catalogue (`unites/terrains/`) : grille régulière en latitude et longitude, au pas de 1
à 2 km, d'altitudes du sol en mètres (entiers 16 bits encodés en base64), avec ses sources. Le scénario le cite par
`theatre.terrain` (null : Terre lisse, comportement d'avant). `node outils/terrain.js` le fabrique depuis les tuiles
terrarium (décodeur PNG sans dépendance, `outils/png.js`), ou en relief synthétique pour les essais
(`terrains/crete_notionnelle` : crête de 1 500 m à 170 km au nord du centre, juste au-delà de la frontière, et massif de 1 200 m au sud-est, qui aveuglent vers l'extérieur les radars voisins). Une fois
fabriqué, le terrain est un fichier : le moteur travaille hors ligne. L'altitude en un point est interpolée entre
les quatre nœuds voisins ; hors de la grille, elle vaut 0.

### 16.2 Masque d'horizon des radars
Pour chaque radar, d'altitude d'antenne z_a = z_sol + h_antenne, le moteur calcule une fois, dans 360 secteurs de
1°, l'angle de site du relief à chaque pas de distance jusqu'à la portée d :
θ(s) = (z_sol(s) − z_a) / s − s / (2 k R_T), k = 4/3, et son maximum courant M(s). Un drone à la distance s, volant à
h_drone au-dessus du sol (suivi de terrain : l'altitude des drones est alors une hauteur sol), est vu si
θ_drone(s) > M(s), c'est-à-dire s'il dépasse tout le relief qui le précède. Avec un terrain, chaque radar voit selon
son masque (en disposition frontière, les radars matérialisés du § 15.1, chacun dans sa portée d) ; un drone est vu
dès qu'un radar en état le voit. La couverture réelle (portée vue dans chaque secteur) remplace les cercles à l'écran.
Le calcul passe par le repère ENU du radar (distance et azimut à mieux que 0,1 % jusqu'à 100 km).

### 16.3 Vue directe des liaisons
Une liaison à vue directe (radio, optique) entre deux antennes d'altitudes z₁ et z₂ distantes de D passe si, en
chaque point à s du premier, z_sol(s) < z₁ + (z₂ − z₁) s / D − s (D − s) / (2 k R_T) (rayon droit, Terre de rayon
effectif). Le test s'applique aux liaisons entre nœuds au sol et à l'accès de chaque avion (altitude de vol au-dessus
de l'ellipsoïde).

## 17 · Circulation de l'information (jalon 8)
### 17.1 La chaîne, pas à pas
1. **Un radar voit.** Un drone entre dans sa portée (ou sort de derrière le relief, § 16.2).
2. **L'information remonte au CDC** après la latence du chemin le plus court par liaisons actives (§ 15.2), ou n'y
   arrive jamais si le radar n'est pas relié ; en réseau complet, aussitôt.
3. **Le CDC attend son délai de réaction** (`bleu.conduite.delai_reaction_s`), puis, à chaque pas de décision, regroupe
   les drones qu'il connaît en pistes (pistage) et affecte à chaque avion libre et joignable sa meilleure piste
   (allocation, § 8.3).
4. **La mission descend à l'avion** après la latence de son accès (§ 15.4) ; l'avion part vers le point
   d'interception à sa vitesse de mise à poste.
5. **L'avion accroche un drone avec son propre capteur** dès qu'un drone qui se rapproche passe à moins de trois
   portées de son arme : il le poursuit sans attendre la conduite, puis tire à portée (§ 4.2).
6. **Les postes sol tirent sur ce qui entre dans leur bulle** ; ils ne sont pas encore prévenus par le réseau
   (jalon 9 : désignation par le centre de détection et de contrôle).

### 17.2 Journal et affichage
Le moteur journalise, en lecture seulement (pas en campagne), chaque maillon : `detection` (drone, radar, instant
d'arrivée au CDC ou null), `mission` (avion, effectif de la piste, nœud d'accès, instant de réception), `reception`,
`contact` (avion, drone), `tir`, `impact`, `ordre`, `panne`, `reseau`. Le journal ne change rien au déroulement :
les bilans de référence restent exacts (`tests/portage_j0.test.js`).

À l'écran (calque « Circulation de l'information ») : impulsion bleue d'un radar vers le CDC avec le nombre de drones
signalés (rouge et arrêtée si l'information ne va nulle part), impulsion blanche du CDC vers l'avion missionné,
cercle blanc quand l'avion la reçoit, tirets jaunes quand il accroche un drone. Le panneau Journal raconte la même
histoire en phrases (détections regroupées par radar sur 10 s), filtrable par famille ; l'inspecteur d'un drone en donne la chaîne complète.

## 18 · Centres de détection et de contrôle (jalon 9)
### 18.1 Plusieurs centres, une situation chacun
Le centre principal (« conduite », affiché CDC) et les centres ajoutés (`bleu.reseau.centres`, nœuds
« centre:<k> ») reçoivent les détections des radars, en font des pistes, envoient les avions et désignent les drones
aux postes sol. Chaque centre a sa propre situation : il connaît un drone vu par le radar i à t + λ_c,i, la latence
du plus court chemin du radar jusqu'à lui ; un chemin peut passer par un autre centre (échange de pistes entre
centres). En réseau complet, tous les centres savent tout aussitôt.

### 18.2 Contrôle des avions
Chaque avion est contrôlé par le centre qui le joint le plus vite (§ 15.2, accès par centre). À chaque pas de
décision, chaque centre affecte les avions libres qu'il contrôle aux pistes des drones qu'il connaît depuis au moins
le délai de réaction. Si un centre tombe, ses avions passent au centre qui les joint encore ; s'il n'y en a plus, ils
ne sont plus affectés. Un seul centre en réseau complet redonne les bilans d'avant (`tests/portage_j0.test.js`).

### 18.3 Désignation des postes sol
Les postes sol d'une cible forment le nœud « sol:<i> ». Un drone est **désigné** aux postes quand un centre le
connaît et que l'information a eu le temps d'aller du centre aux postes : connu_c + λ_c,sol ≤ t. Désigné, le poste tire
aussitôt qu'il est dans sa bulle, sur le plus proche ; sinon, le poste doit l'acquérir seul : il prend le drone qui
entre dans sa bulle (le plus éloigné, le premier que voit son capteur), que les postes voisins de la même cible n'ont
pas déjà en acquisition, le garde tant qu'il y reste, et ne tire qu'après le délai d'acquisition de son unité
(`acquisition_s`, 10 s pour le poste notionnel). Sur le scénario de référence en liaisons (8 raids), les postes
reliés au CDC abattent 312 drones, contre 231 sans liaison ; les frappes passent de 432 ± 52 à 515 ± 42.
En réseau complet, tout drone connu est désigné. Le journal distingue les tirs désignés des tirs après acquisition.

### 18.4 Éditeur
Outil CDC (K) : ajouter un centre ; il se déplace, se supprime, se met hors service en cours de raid comme un
radar. L'outil Liaison relie aussi un centre, ou les postes d'une cible (clic sur la cible). Le réseau par défaut
relie chaque radar au CDC au fil, le CDC à chaque groupe d'avions par radio, aux postes de chaque cible et à chaque
autre centre au fil.

## 19 · Drones défensifs (jalon 10)
### 19.1 Principe
Les drones défensifs sont des vecteurs du catalogue (`unites/vecteurs/drones_defensifs/`), rangés comme les avions
dans `bleu.avions` : ils attendent sur une position, sont affectés par le centre qui les joint (§ 18.2), rallient
leur point, accrochent avec leur propre capteur le drone ennemi qui se rapproche (§ 17.1) et l'engagent. Seuls
changent leur vitesse, leur emport et leur famille (`type_vecteur`). Modèles notionnels par classe : ordres de
grandeur publics, pas de performances de systèmes réels, ni de loi de guidage.

### 19.2 Drones armés et intercepteurs à usage unique
- **Drone armé** : deux charges de courte portée (1 km, Pk 0,4), tir « tire et oublie » (§ 4.2), réutilisable.
- **Intercepteur à usage unique** : il est son arme ; il percute sa cible à 300 m près (Pk 0,6) et se perd à son
  premier tir, qu'il la détruise ou non (`consomme_au_tir`). Le bilan compte les intercepteurs perdus.

### 19.3 Brouilleurs
Un brouilleur ne tire pas. Effet de zone notionnel, sans modèle de signal ni de contre-mesure : chaque drone ennemi
actif à moins du rayon r du brouilleur (3 km) est neutralisé, à chaque pas Δt, avec la probabilité
p = 1 − exp(−Δt / τ), τ étant la constante de temps du brouillage (60 s) ; un drone maintenu t secondes dans le
rayon y échappe avec la probabilité exp(−t / τ). Le bilan compte les drones neutralisés par brouillage.

Le scénario de référence porte un groupe vide de chaque famille : ses bilans sont inchangés, et les curseurs
« Drones défensifs » du panneau Scénario les remplissent.

## 20 · Auto-configuration (jalon 11)
### 20.1 Construction
La demande réunit les menaces à considérer (tactique et nombre de drones, une ou plusieurs), les moyens disponibles
(radars, centres, cibles à défendre, postes et munitions sol, avions, drones défensifs) et une zone : un pays
(`cartes/frontieres/pays.json`, Natural Earth, domaine public ; on retient son contour le plus étendu, la métropole
plutôt qu'une île) ou une zone dessinée dans l'éditeur. Le scénario construit :
- centre le théâtre sur le barycentre de la zone, de rayon le rayon circonscrit, et pose la zone comme zone protégée
  (les incursions s'y comptent) ;
- répartit les cibles dans la zone par tirage du point le plus éloigné des points déjà retenus parmi des candidats
  intérieurs ; le CDC principal au barycentre s'il est dans la zone, sinon sur la cible la plus centrale ; les autres
  centres de la même façon ;
- pose les radars à pas régulier le long du contour (disposition « sites », § 15.1).

### 20.2 Recherche de la répartition
Trois paramètres décrivent la répartition : `avions` (fraction du chemin du centre de la zone vers des points du
contour régulièrement espacés, où orbitent les avions : 0,35, 0,6 ou 0,85), `drones` (éloignement des drones
défensifs autour des cibles, en fraction de la moitié du rayon : 0,1 ou 0,5) et `radars` (poussée des radars
au-delà du contour, en fraction de leur portée : 0 ou 0,5). Partant de (0,6 ; 0,1 ; 0), la recherche essaie tour à
tour les autres valeurs de chaque paramètre et garde celles qui baissent les frappes moyennes, toutes menaces et
toutes graines confondues (nombres aléatoires communs, § 14.3). La répartition **uniforme** (orbites tirées au
hasard sur le disque du théâtre, radars sur le contour) sert de référence : l'écart retenu − uniforme est donné
avec son IC à 95 % sur les raids appariés, et déclaré significatif si z > 3. Recherche locale, pas optimum global :
elle trouve une bonne répartition parmi celles décrites, pas la meilleure possible.

### 20.3 Bibliothèque
`node src/autoconfig.js` écrit le scénario dans `scenarios/` et réindexe la bibliothèque (`scenarios/index.json`) ;
dans l'interface, le résultat s'applique, se range dans la bibliothèque du navigateur ou s'exporte. La liste
« Bibliothèque » du panneau Scénario charge un scénario du dépôt ou du navigateur comme nouvelle base.

## 21 · Déploiement unité par unité (jalon 12)
### 21.1 Radars d'unités différentes
En disposition `sites`, chaque site peut citer sa propre unité (`bleu.radar.sites[].unite`) et ses surcharges. Sa
hauteur d'antenne fixe l'altitude du site, et sa portée contre l'essaim est `d_i = min(√(2 k R_T)(√h_i + √h_c),
portée_max_i)`. Détection, réseau d'information et masques de relief prennent `d_i` site par site. Sans unité propre,
un site prend celles du radar commun, et le résultat est inchangé.

### 21.2 Batteries placées
`bleu.sol.batteries[]` place des batteries une à une, en plus des `nombre` postes répartis sur les cibles. Chacune a
sa position, ses munitions et son unité (portée, Pk, engagements par passage, délai d'acquisition, algorithme
`tir_sol`). Elle tire sur sa propre bulle avec sa propre cadence. Pour le réseau, elle est rattachée à la cible la
plus proche et partage son nœud `sol:<i>` (désignation et latence, § 18.3).

### 21.3 Algorithmes par unité, par groupe ou par centre
Les `surcharges` d'un groupe, d'un site ou d'une batterie peuvent porter `algos` ; ils ne remplacent que les rôles
qu'ils citent, comme chez une unité fille (§ 10.1). Un centre secondaire peut avoir son algorithme d'allocation
(`bleu.reseau.centres[].allocation`) ; sinon il prend celui de `bleu.conduite`.

### 21.4 Équipements de communication
`bleu.reseau.equipements[]` déclare les moyens dont chaque nœud est équipé (radio, satellite, filaire, optique…).
Dans le navigateur, la liaison tirée à la main (outil Liaison, ou clic sur un moyen de la palette) prend le moyen
choisi, même absent de l'équipement déclaré d'un bout, qui en est alors complété ; entre deux nœuds au sol, elle est
refusée, raison affichée, si la distance dépasse la portée. Le client Godot garde la règle du moyen commun, le plus
rapide à défaut du choix. La portée d'une liaison de vecteurs se juge à la simulation, avion par avion (§ 15.2).
La fiche de chaque unité liste ses connexions par famille de moyen : autre extrémité, moyen, distance sur portée
(à l'orbite moyenne pour des vecteurs), latence et état. « Relier
automatiquement » relie toute paire de nœuds qui partagent un moyen, si la distance tient dans sa portée et, pour un
moyen à vue directe, si l'horizon (et le relief) le permet. Le moteur ne lit que les liaisons qui en résultent (§ 15.2).

### 21.5 Éditeur de déploiement
En mode édition, la palette « Déployer » liste le catalogue par famille. On clique une unité puis la carte, ou on la
glisse. Un moyen de communication ou un armement se dépose sur une unité déjà placée. Chaque dépôt et chaque réglage
de la fiche (modèle, algorithmes par rôle, munitions, effectifs, moyens) est une modification par chemin du scénario.
L'annulation, l'export, la bibliothèque et le rejeu valent donc d'office. Un groupe de vecteurs grossit à chaque dépôt :
les orbites des avions déjà placés sont figées et les nouveaux orbitent au point déposé.

### 21.6 Aides au déploiement (jalon 13)
En édition, la vue est verrouillée de dessus : ni inclinaison, ni rotation, ni relief 3D, ni globe ; elle reprend ses
réglages à la sortie. Ces aides n'entrent jamais dans le calcul : elles ne changent que le point où l'on pose.

- **Règle** : distance et cap initial sur l'ellipsoïde (Vincenty, § 9), tracés le long de la géodésique.
- **Aimantation à la grille** : la grille de pas `p` vit dans le plan azimutal équidistant du théâtre. Un point à la
  distance `d` et à l'azimut `α` de l'origine a pour coordonnées `x = d sin α`, `y = d cos α`, arrondies au multiple de
  `p` le plus proche, puis ramenées sur l'ellipsoïde. Hypothèse : maille régulière dans ce plan, donc légèrement
  déformée loin de l'origine ; elle sert à aligner des unités, pas à mesurer.
- **Aimantation aux unités** : la pose vient sur l'unité à moins de 12 px du curseur, hors unités déplacées.
- **Aperçus** : un radar montre sa portée contre l'essaim, `min(horizon(h, altitude de l'essaim), portée instrumentée)`
  (§ 2), sans masquage par le relief ; une batterie, sa bulle ; une liaison, `portée_liaison` (§ 15.2) depuis son premier
  nœud, l'autre extrémité supposée au sol sur le mât du moyen.
- **Regroupement** : les avions à moins de 14 px à l'écran portent le nombre d'avions superposés ; le dessin et la
  sélection de chacun ne changent pas.

## 22 · Essaim réactif (jalon 16)
### 22.1 Principe et perception
Par défaut l'essaim ne réagit pas (`rouge.reaction` null) : tout résultat antérieur est inchangé. Avec un algorithme
de réaction (rôle `reaction`, `algos/global/reaction/…`), chaque drone remet en cause sa route et sa cible pendant le
vol, à partir de ce que l'essaim sait de la défense. Modèle notionnel de décision, sans performances réelles.

Hypothèses de perception, toutes simplificatrices :
- **Réseau maillé connexe** : un drone perdu (abattu air ou sol, neutralisé par brouillage) est connu de tout
  l'essaim Δ_m secondes plus tard (`reaction_delai_s`) avec sa dernière position et l'instant ; de même une frappe
  sur une cible. L'essaim ne voit ni les radars, ni les avions, ni les postes : il n'apprend que par ses pertes.
- **Foyers de pertes** : chaque perte connue rejoint le foyer le plus proche à moins de r_d (`reaction_rayon_danger_km`)
  de son centre, sinon fonde un foyer centré sur elle. Un foyer de n ≥ n_s pertes (`reaction_seuil_pertes`) est
  tenu pour défendu.
- **Bilan par cible** : pour la cible k, P_k pertes connues à moins de r_d d'elle et F_k frappes connues. L'essaim
  estime la survie au terminal par la règle de succession de Laplace : ŝ_k = (F_k + 1) / (F_k + P_k + 2).
- Les décisions se prennent tous les Δ_r secondes (`reaction_pas_s`), et seulement quand la connaissance de
  l'essaim a changé depuis la décision précédente. Aucun tirage aléatoire : la réaction ne change pas le déroulement
  du générateur, et un duel A/B (§ 14.3) avec et sans réaction garde ses nombres aléatoires communs.

### 22.2 Réaffectation de cible
Un drone engagé (à moins de r_d de sa cible) n'en change plus. Sinon, il compare sa cible c aux cibles k dont la
distance au sol d_k vérifie d_k ≤ (1 + a) d_c (a : `reaction_allongement_max`) et qui ont déjà été frappées
(F_k ≥ 1 : brèche avérée), et passe à la meilleure si ŝ_k − ŝ_c ≥ g (`reaction_seuil_gain`), au plus m fois
(`reaction_reaffectations_max`). Seul le dernier point de sa route change : un plan de vol ou un couloir déjà engagé
est gardé. L'effet recherché : déporter l'effort des cibles dont les postes tuent vers celles qui laissent passer.
La condition de brèche est mesurée : sans elle, les drones fuyaient vers des cibles jamais approchées, aussi
défendues que les autres, et abandonnaient des cibles dont les postes allaient manquer de munitions (essaim dispersé
du scénario de référence : 100 frappes au lieu de 163 sans réaction, graine 1).

### 22.3 Contournement des foyers
Pour la branche en cours (du drone au prochain point de route, distance d_w, azimut α_w), un foyer défendu de centre
à la distance d_f et à l'azimut α_f est sur le chemin si 0 < x < d_w et |y| < r_d, avec, sur la sphère de rayon
R = 6 371 km (approximation sphérique, réservée à la décision ; le mouvement reste géodésique, § 9.3) :
- écart latéral y = R asin(sin(d_f / R) sin(α_f − α_w)),
- abscisse x = R acos(cos(d_f / R) / cos(y / R)) si cos(α_f − α_w) > 0, sinon négative.

Seuls les foyers qui contiennent une autre cible que la sienne (à moins de r_d) sont contournés : ce sont des sites
défendus fixes. Les pertes dues aux avions suivent des avions qui bougent, et les contourner allongeait les routes
sans gain (−1 % à −3 % de frappes mesurés sur le scénario de référence) ; on ne contourne pas non plus sa propre cible. Le drone insère alors
un point de détour à la tangente du cercle de rayon ρ = 1,3 r_d, du côté où passe déjà la branche :
azimut α_f ∓ asin(min(1, ρ / d_f)) (signe opposé à celui de y), distance √(max(d_f² − ρ², 0)) (plan tangent local,
d_f ≪ R). Le détour est refusé s'il allonge la branche de plus de a d_w, ou si le drone a déjà fait
`reaction_detours_max` détours. Le foyer le plus proche sur le chemin est traité d'abord ; les suivants le seront
aux décisions d'après.

### 22.4 Esquive
Un drone visé par une roquette air en vol le sait (alerte d'approche notionnelle) et manœuvre jusqu'à l'impact : le
Pk du tir est multiplié par (1 − e) (`reaction_esquive_reduction`) et la progression du drone le long de sa route par
(1 − v_e) (`reaction_esquive_perte_vitesse`) tant qu'un tir le vise. Les tirs sol, résolus à l'instant (§ 8.5), et le
brouillage n'ouvrent pas d'esquive. Effet agrégé, sans loi de guidage ni de manœuvre.

### 22.5 Bilan et inspecteur
Avec une réaction, le bilan ajoute `reaffectations`, `detours` et `esquives` (nombre de tirs air esquivés, qu'ils
aient porté ou non). Le journal garde chaque réaction (`reaction` : drone, nature, cible ou point de détour, foyer),
que l'inspecteur relit pour dire pourquoi un drone a changé de route.

### 22.6 Effet mesuré
Duel apparié (§ 14.3) sur le scénario de référence, graines 1 à 10, réglages par défaut : frappes moyennes sans
réaction, puis écart avec réaction et son intervalle de confiance à 95 % (Student, 9 degrés de liberté).
- `fourmi` : 362 frappes, +147 ± 80 (+41 %) ; la colonne compacte apprend peu à temps, l'esquive porte l'essentiel.
- `direct` : 486 frappes, +90 ± 68 (+18 %).
- `disperse` : 182 frappes, +115 ± 14 (+63 %) ; les départs étalés laissent aux derniers drones le temps d'apprendre
  des premiers.

## 23 · Vue Observer en 3D (jalon 14)
La vue 3D (CesiumJS) n'entre jamais dans le calcul : elle montre les positions géodésiques du moteur, sans second
calcul, selon les mêmes calques que la 2D. Hypothèses d'affichage :

- **Altitudes** : drones et vecteurs sont dessinés à leur altitude du moteur **au-dessus du sol affiché**, et non de
  l'ellipsoïde. Le moteur fait voler l'essaim à altitude constante au-dessus de l'ellipsoïde : un drone à 100 m passerait
  sinon sous un relief de 1 000 m. Cet écart ne concerne que l'image : la position horizontale est exactement celle du
  moteur, l'altitude affichée dans l'infobulle aussi, et le calcul n'en dépend pas. Le facteur d'exagération éventuel,
  affiché à l'écran, multiplie cette hauteur. Une tige relie chaque unité en vol au sol. Radars à la hauteur de leur mât
  au-dessus du relief, batteries, centres et sites posés au sol.
- **Silhouettes** : un drone à moins de 80 km de la caméra est dessiné en silhouette orientée selon son cap vers le
  prochain point de sa route, sinon en point ; au plus 150 tiges de drones, au-delà un nuage de traits ne se lit plus.
- **Modèles** : une unité dont l'icône a un fichier `modeles/<icone>.glb` (classes notionnelles, `node outils/modeles3d/classes.js`) ou `prive/modeles/<icone>.glb` est dessinée en modèle 3D entre 60 m et
  400 km de la caméra, à sa taille réelle mais jamais sous 80 pixels ; le pictogramme revient au-delà. Le modèle d'un radar
  est posé au sol, la hauteur de mât restant celle du moteur. Ces fichiers sont des images d'identification. Leur peinture est
  cuite dans une texture : chaque partie est dépliée sur les six faces d'un cube, et chaque texel reçoit la couleur d'une
  fonction évaluée à sa position 3D (camouflage sans raccord, panneaux, marquages). Elle est illustrative, ni relevée sur
  photographie ni exacte. Dans le navigateur, la lumière suit la caméra et l'ambiance est neutre, pour qu'aucun point de vue
  ne laisse le modèle à contre-jour ; Godot garde sa lumière figée dans les couleurs de sommets. La caméra « Suivre la
  sélection » se place à 70 m d'une unité à modèle, contre 12 km pour les autres. Les 40 drones les plus proches, à moins de
  30 km, sont dessinés en modèle au moins 40 pixels ; le reste de l'essaim garde silhouettes et points. Ces modèles ne se cliquent
  pas. Les formes viennent d'archétypes paramétrés (`outils/modeles3d/archetypes.js`) : silhouette de classe aux dimensions de
  l'objet, pas relevé détaillé d'un système.
- **Orientation** : toutes les vues (2D, 3D, rejeu) lisent le même cap. Celui d'un drone vise le prochain point de sa
  route. Un vecteur défensif garde l'azimut sphérique de son dernier déplacement ; immobile en orbite, il garde ce cap,
  et regarde le nord tant qu'il n'a pas bougé. Le cap n'entre dans aucun calcul de la simulation. Unités au sol non orientées.
- **Relief** : tuiles « terrarium », `h = 256 R + G + B / 256 − 32768` (m), au plus proche voisin sur une grille de
  65 × 65, sans correction du géoïde (environ 50 m en France), sans effet puisque tout est dessiné au-dessus de ce même
  sol. Les altitudes négatives sont ramenées à 0 : le fond marin n'est pas montré, et les terres sous le niveau de la mer
  sont affichées à ce niveau. Les PNG sont décodés sans canvas, parce qu'une relecture de canvas peut être bruitée par la
  protection anti-pistage du navigateur : un bit de rouge vaut 256 m.
- **Ombrage** : une couche calculée sur les mêmes tuiles, jusqu'au zoom 12, rend le relief lisible de haut. Lumière du
  nord-ouest à 45° d'élévation ; `pente = Δh / (2 m) × max(1, (m / 30) ^ 0,25)`, `m` la taille du pixel en mètres, ce
  renfort compensant le lissage des tuiles lointaines ; opacité `min(0,6 ; 2 |e − e_plat|)`, noire à l'ombre, blanche
  au soleil, nulle sur le plat. Ces pentes renforcées sont un choix d'image, sans valeur de mesure.
- **Exagération** : le facteur choisi étire le relief comme les hauteurs de vol, jamais la forme des modèles 3D ; à 1, tout est à l'échelle. Les symboles restent visibles à travers le terrain, pour ne pas perdre une unité derrière une crête. Le relief du moteur (§ 16) reste celui du scénario ; celui de cette vue ne sert qu'à l'image.
- **Couvertures** : un contour à la hauteur de l'essaim, puis à 1 500 et 5 000 m au-dessus du sol pour ceux qui sont
  plus hauts que lui. Sur relief, chaque contour vient de `couverture_reelle` (§ 16.2) ; sans relief, de la portée du
  moteur (§ 2), `min(horizon(h, z), portée instrumentée)`. Hypothèse d'image : un contour est tracé à niveau, au sol du
  radar plus sa hauteur, sans épouser le relief point par point.
- **Bulles** : demi-sphères de la portée du poste, centrées au sol sous le poste (arrondi à 20 m), dont l'opacité suit
  les munitions restantes. Leur bord descend de `r / (2 R) + 0,02` rad sous l'horizontale, `r` le rayon et `R` = 6 371 km,
  pour rester enterré malgré la courbure de la Terre et le relief.
- **Satellite** : le sommet de l'arc (120 km) est figuratif, à l'échelle du théâtre, sans rapport avec l'orbite réelle.
- **Caméras** : une caméra posée sur un radar ou sur un site regarde le barycentre des drones en vol (moyenne de leurs
  latitudes et longitudes, sans rôle dans le calcul) ; le site observé est la cible que visent le plus de drones en vol,
  ou la plus frappée s'il n'y en a plus.

## 24 · Rejeu pour moteur de jeu (jalon 15)

Le rejeu met en fichier un raid simulé, pour le relire dans un moteur de jeu. Il observe la simulation et n'y change
rien : le test vérifie que le bilan est celui d'une simulation sans journal ni observateur. Format : docs/FORMATS.md § 6.

Hypothèses de restitution, sans effet sur le calcul :

- **Échantillonnage.** Une image à chaque multiple du pas d'échantillonnage (0,5 s par défaut), borné par le pas de
  simulation. Entre deux images, le client interpole : à 800 km/h, un drone parcourt 111 m en 0,5 s en ligne quasi droite.
- **Repère.** ENU rigide, tangent à l'origine du théâtre : rotation et translation de l'ECEF, sans déformation ni
  projection. Il redonne la position du moteur à l'arrondi près (10 cm).
- **Cap.** Celui du moteur (§ 23).
- **Terrain exporté.** Le maillage relie les nœuds de la grille du moteur par des triangles, sans recalcul d'altitude :
  entre deux nœuds, il peut s'écarter de l'interpolation bilinéaire du moteur (§ 16), d'autant plus que `--pas-km` est grand.

## 25 · Couvertures par objet et résultante des C2 (docs/PLAN_JEU.md, étape 3)

Chaque objet porte jusqu'à trois enveloppes, calculées une seule fois par `src/moteur/couvertures.js` et lues par toutes les
interfaces. Toutes sont données à l'altitude de l'essaim.

### 25.1 Détection

Un radar voit jusqu'à min(horizon radar, portée instrumentée) (§ 2), réduit par le relief s'il y a un terrain (§ 16.2).

### 25.2 Conduite de tir

Distance à laquelle un effecteur suit assez bien une cible pour tirer dessus, par son propre capteur (radar de conduite,
optronique, désignateur). C'est une contrainte du moteur : un effecteur ne tire pas au-delà.

  conduite = portee_conduite si l'unité la déclare, sinon facteur_conduite × portée de l'arme

- Un **poste** est aussi borné par l'horizon de son capteur, de hauteur `hauteur_conduite_m`, contre un drone à l'altitude
  de l'essaim (§ 2), et, sur un terrain, par son masque d'horizon (§ 16.2). Sa bulle de tir devient :

    r_tir = min(portée de l'arme, conduite, horizon de conduite)

  La cadence du § 5 se calcule sur r_tir : la traversée utile est celle que le poste peut suivre.
- Un **vecteur** (avion, drone défensif) vole au-dessus du relief : ni horizon ni masque. Il tire à min(portée de l'arme,
  conduite), et sa conduite est aussi la distance à laquelle il accroche seul un drone. Le facteur 3 du catalogue est l'ancienne règle
  « trois portées d'arme » : le comportement des unités qui ne déclarent rien ne change pas.

Limite : les formules fermées (§ 4 et § 5) supposent la conduite non contraignante. Quand elle l'est, le moteur fait foi.

### 25.3 Interception

Volume où l'objet peut réellement détruire un drone.

- **Poste** : sa bulle de tir r_tir (fixe).
- **Vecteur** : disque autour de sa position, de rayon

    r_int = min(portée de l'arme, conduite) + v_mise_a_poste × t

  où t est le délai disponible du § 3.2. Il dit jusqu'où le vecteur peut aller chercher un drone détecté à temps. Hypothèses : ligne
  droite, vitesse constante, pas de virage (§ 3.1). Ce rayon est un indicateur : le moteur, lui, simule le vol. Un objet sans
  munitions n'a plus d'interception.

### 25.4 Résultante d'un C2

La couverture d'un centre est **l'union des couvertures des objets qui lui sont reliés à l'instant considéré** :

- détection : les radars en état dont la latence vers ce centre est finie (§ 18) ;
- conduite et interception : les postes des cibles qu'il joint (§ 18.3), et les vecteurs à portée d'une liaison vers lui (§ 15.2).

Elle change avec le réseau : une liaison coupée ou un centre détruit retire aussitôt les objets concernés. Un centre hors
service n'a aucune couverture. La surface annoncée se mesure sur une grille de 2 km : l'erreur reste petite devant les
incertitudes de portée, et le calcul n'entre pas dans la simulation.

## 26 · Partie en direct (docs/PLAN_JEU.md, étape 5)

Une partie jouée en direct exécute la même boucle `avancer_monde` que `simuler`, un pas à la fois. Le joueur n'ajoute que
des ordres du § 12.4 : aucune autre règle.

- **Instant d'un ordre.** Un ordre donné pendant que le monde est à l'instant `t` prend l'instant `t + pas` : celui du pas
  suivant, le premier à pouvoir l'exécuter. Il garde ensuite le trajet d'un ordre de scénario, latence du réseau comprise.
- **Rejouabilité.** Le scénario de départ et ses ordres, relus par `simuler`, redonnent la même partie au bit près : le
  point visé est arrondi à 1e-7 degré (1 cm) puis converti par la fonction de la résolution, et le test le vérifie.
- **Point visé.** Le client donne `(e, n)` dans le repère ENU du rejeu (§ 24). Le serveur retient le point d'altitude nulle
  de cette position, en cherchant la hauteur `u` du plan tangent qui l'annule ; la hauteur du relief n'intervient pas,
  puisqu'un ordre de ralliement ne porte que sur la position horizontale.
- **Horloge.** Le temps réel décide seulement combien de pas jouer. Si le calcul ne suit pas la vitesse demandée, le retard
  est abandonné et la vitesse obtenue s'affiche ; les pas joués restent les mêmes, la partie va seulement moins vite.

Les éditeurs du client (FORMATS § 10.4 et 10.5) ne changent aucune règle de simulation. Le pinceau de relief calcule ses distances en
plan local, à titre d'outil de dessin ; seules les altitudes enregistrées entrent dans le moteur, comme celles d'un terrain importé (§ 16).
Un terrain retouché garde son identifiant : le moteur compare son contenu, et non son nom, pour décider de refaire grille et masques.

## 27 · Menaces multiples, SER et trajectoire balistique

L'essaim reste la menace principale : un seul type, une seule altitude. `rouge.groupes` ajoute des groupes, chacun avec son unité, son
point de départ, sa cible, son altitude ou sa trajectoire. Sans groupe, sans `ser_m2` et sans `ser_reference_m2`, rien ne change.

### 27.1 Portée radar et surface équivalente

L'équation du radar donne une portée proportionnelle à la racine quatrième de la SER. La portée du catalogue vaut pour la SER de référence du radar :

    d = min(horizon(h_r, h_c), portee_max × (SER / SER_ref)^(1/4))

Si le radar n'a pas de `ser_reference_m2` ou la menace pas de `ser_m2`, le facteur vaut 1. Hypothèses : SER constante quel que soit l'aspect,
pas de fluctuation (radar parfait dans sa portée, § 7) ; les SER sont des ordres de grandeur.

### 27.2 Détection des groupes et affichage

Un objet de groupe se détecte à son altitude du moment (§ 2) et selon sa SER. Le calque « Portée radar par menace » trace, pour chaque radar,
la portée instrumentée et une couleur par classe de menace, avec le même calcul ; un arc balistique s'y lit à son apogée. Limite : sur un
terrain, les masques d'horizon restent calculés à l'altitude de l'essaim (§ 16.2), donc approchés pour les groupes.

### 27.3 Trajectoire balistique

Arc au-dessus de la géodésique, à vitesse au sol constante V, de longueur L et d'apogée H :

    h(s) = 4 H (s / L) (1 − s / L)

Hypothèses : ni propulsion, ni rentrée atmosphérique, ni manœuvre. Le modèle situe altitude et temps de vol ; il ne décrit aucun missile réel.

### 27.4 Engagement

Un avion n'engage pas une trajectoire balistique. Seul un poste déclaré `anti_balistique` le peut, dans sa bulle de tir habituelle. Limites :
la bulle reste calculée à l'altitude de l'essaim (§ 25.2), ce qui est prudent contre un objet plus haut ; la cadence (§ 5) et le Pk ne
dépendent pas de la vitesse de la cible.


## 28 · Débriefing de fin de raid
Le débriefing se calcule après le raid, à partir de l'état final du monde et de son journal (`src/vue/debriefing.js`). Il
ne change rien à la simulation : c'est une lecture, valable en vue 2D comme en 3D.

### 28.1 Note de la défense
Les menaces comptent l'essaim et les groupes (§ 27), leurres exclus : sans charge d'attaque, ils ne sont ni
menaces ni frappes — ils sont rapportés à part (leurres abattus, leurres parvenus). Une menace est interceptée si
elle est détruite (air, sol ou brouillage), et frappe si elle arrive. Taux d'interception τ = interceptées /
menaces. Note : A si τ ≥ 95 %, B si τ ≥ 85 %, C si τ ≥ 70 %, D si τ ≥ 50 %, E sinon. Ces seuils sont un barème
de jeu, sans autre fondement.

### 28.2 Cause de chaque frappe
Une frappe reçoit la première cause qui s'applique : **non détectée** (aucun radar ne l'a vue), **détectée, inconnue de
la conduite** (vue, mais l'information n'a atteint aucun centre), **connue, jamais engagée** (aucun tir ne l'a visée),
**engagée, manquée** (au moins un tir, aucun n'a porté). La cause dominante d'une cible est la plus fréquente parmi ses
frappes.

### 28.3 Tireurs, capteurs, chronologie
- **Tireurs** : par unité (postes sol regroupés par unité, avions par groupe), tirs, coups au but et réussite
  (coups / tirs). Un poste est **épuisé** s'il n'a plus de munitions ; son instant d'épuisement est celui de son dernier
  tir. Les tirs sont ceux du journal : un tir dont la cible est tombée entre-temps n'y figure pas.
- **Capteurs** : premières détections par radar, d'après le journal (§ 17). En réseau complet, la première détection
  est attribuée au radar le plus proche du drone : un radar « sans détection » a pu voir des drones déjà connus.
- **Chronologie** : frappes par tranche de 5 min.

### 28.4 Points faibles
Au plus cinq constats, chacun chiffré, dans cet ordre : cause dominante de toutes les frappes ; cible la plus frappée et
sa cause dominante ; postes épuisés avant la fin du raid, avec le premier instant d'épuisement ; radars sans aucune
détection ; plus de la moitié des munitions air restantes alors que des menaces ont frappé (aviation sous-employée).

## 29 · Incidents de scénario
Un incident est une panne datée (§ 15.4) que le concepteur du scénario pose, avec une cause qui se lit à l'écran. Aucun
adversaire ne le provoque : il raconte ce qui arrive à un dispositif réel (usure, entretien, ciel, transmissions).

- **Cause** (`pannes[].cause`) : `panne` (défaut), `maintenance`, `meteo` ou `coupure`. Elle ne change que le récit :
  journal, annonce à l'écran, débriefing.
- **Portée réduite** (`pannes[].portee`, radar seulement) : facteur f dans ]0, 1[. Le radar reste en service mais ne voit
  qu'à f fois sa portée (distance oblique au drone). Sans `portee`, l'élément est hors service. Avec la couverture
  frontière (§ 15.1), qui ne désigne pas de radar, le drone vu est attribué au radar en état le plus proche, qui doit
  encore le voir à sa portée réduite.
- **Batterie** (`batterie:<j>`, j-ième batterie placée, § 21.2) : hors service, elle ne tire ni n'acquiert pendant
  l'incident ; ses munitions restent.
- **Récit** : chaque début et chaque fin d'incident s'inscrit au journal (`incident` : élément, cause, portée, début ou
  fin) et s'annonce à l'écran, en 2D comme en 3D.
- **Tirage au hasard** : l'éditeur peut poser des incidents tirés à graine (`src/vue/incidents.js`) ; le tirage ne
  touche pas au générateur du raid, il écrit des pannes dans le scénario comme un geste de l'éditeur.

## 30 · Mise en scène
Effets d'écran tirés de l'état du monde et de son journal, sans aucun effet sur la simulation (`src/vue/ambiance.js`,
`src/vue/radio.js`, `src/vue/sons.js`).

- **Dégâts d'une cible** : niveau 0 intacte, 1 touchée (au moins une frappe), 2 endommagée (au moins 20 % de
  `rouge.concentration_max`), 3 en flammes (au moins 60 %). Un panache de fumée monte de la cible, d'autant plus haut et
  dense que le niveau est grand ; au niveau 3, sa base brûle. Le nombre exact de frappes reste écrit près de la cible.
- **Radio de la conduite** : le journal se lit aussi en messages radio sous-titrés. La conduite s'appelle « Égide », les
  radars « Vigie n », les avions par l'indicatif de leur groupe (oiseaux de proie, inventés) et leur rang. Au plus un
  message toutes les 1,5 s de temps réel, le plus important d'abord : impact, puis mission et contact, puis tir et
  détection.
- **Bruitages** : banque de sons calculée hors ligne par `outils/sons/generer.js` (synthèse à graine : explosions en
  couches avec réverbération, départs de missiles et de roquettes, interceptions, radio, alerte), écrite en WAV dans
  `sons/`, sans aucun enregistrement emprunté. Une explosion répond à une frappe, un départ de missile à un tir sol, une
  roquette à un tir air, une interception à un tir au but, une alerte au début d'un incident (§ 29). Chaque son est joué
  dans une variante tirée au hasard, à ±10 % de hauteur, derrière un compresseur ; au plus dix à la fois, avec un écart
  minimal par sorte. Coupés au départ : bouton Son ou touche M.

## 31 · Brouillard de guerre (vue du CDC)
Affichage seulement : la simulation garde ses positions vraies (`src/vue/brouillard.js`). Dans la vue du CDC (touche V),
un drone connu de la conduite s'affiche en piste, et non à sa position vraie.

- **Renouvellement** : la piste est mise à jour toutes les 10 s, comptées depuis l'instant où la conduite a connu le drone.
  Entre deux mises à jour, elle reste au dernier plot relevé à cet instant ou avant (plots toutes les 4 s, § 23).
- **Erreur de position** : à chaque mise à jour, la piste s'écarte du plot d'au plus 300 m, dans une direction et d'une
  longueur fixées par le drone et le rang de la mise à jour (pas de tirage : la même lecture redonne la même image).
- **Incertitude** : un cercle de rayon 300 m + v × âge, v la vitesse de l'essaim et âge le temps depuis le plot,
  entoure la piste : un drone de l'essaim y est toujours (un objet de groupe, plus rapide, peut en sortir).
