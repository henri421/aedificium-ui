# aedificium-ui

Primitives d'interface communes aux outils de calcul de la suite
[Aedificium web](https://henri421.github.io/WebAedificium/) : `section-uls`,
`poinconnement`, `assemblages-ec3`.

Seulement ce qui doit se comporter **à l'identique** d'un outil à l'autre :

| Primitive | Rôle |
| --- | --- |
| `JETONS`, `valeursDesJetons` | bloc `:root` de l'identité graphique, embarqué dans les documents exportés |
| `echapper` | échappement HTML/SVG |
| `nombreAffiche` | nombre affiché : 3 décimales au plus, sans zéros inutiles (`1,2`, `0`) |
| `tauxAffiche` | taux arrondi vers le verdict, sans zéros inutiles (`0,999`, `1`) |
| `notationHtml` | notation en HTML sûr : `M_Ed` → `M<sub>Ed</sub>`, `sigma_s` → `σ<sub>s</sub>`, `mm2` → `mm²` |
| `notationSvg` | notation dans un `<text>` SVG, décalages par `dy` : `l_0^2` |
| `notationTexte` | notation en texte brut (CSV) : `M_Ed` → `MEd`, `gamma_M0` → `γM0` |
| `nombreFr`, `lireNombre` | nombres à la française ; jamais de NaN ni de « -0 » à l'écran |
| `tauxFr` | taux arrondi **vers le verdict** : jamais « 1,000 » à côté d'un verdict contraire |
| `svgAutonome` | dessin exporté avec ses styles en ligne |
| `csv`, `resultatsEnCsv` | CSV pour tableur français (point-virgule, BOM, aucun bloc omis) |
| `telecharger`, `ouvrirOuTelecharger` | sortie des documents, sans serveur |

Les formulaires, la persistance et les vues restent propres à chaque outil.
La décision est motivée dans `WebAedificium/DECISION-interface-commune.md`.

## Langue

Depuis la v1.5.0, chaque app existe en français (`index.html`) et en anglais
(`en/index.html`), avec une seule compilation. Au démarrage, l'app appelle
`definirLangue(langueDuDocument(document))` avant tout rendu ; les nombres
(point décimal en anglais), le CSV (virgule en séparateur en anglais) et la
note suivent alors la langue. `lienDeLangue` donne le bouton FR / EN de la barre ;
`traducteur` traduit les phrases du noyau de calcul, et
`constatsAffichage(texte, { langue: 'en' })` y chasse les restes de français.

## Projets et feuilles de calcul (v1.6.0)

Deuxième exception à la règle : la persistance des **projets de la suite**
(étape 9.5 du plan). Toutes les apps sont publiées sur la même origine
(`henri421.github.io`) et partagent une base IndexedDB `aedificium`.

- `src/projets.ts` : moteur pur, sans import. Arborescence projet → dossiers →
  éléments → calculs (une app) → feuilles. Une feuille est complète, ou
  **héritée** d'une autre : elle ne stocke que ce qui diffère (`surcharges`,
  chemin JSON → valeur) et suit sa feuille d'origine pour le reste. Fichier
  `aedificium-projet/1`.
- `src/projets-stockage.ts` : dépôt IndexedDB partagé, dépôt en mémoire.
- `src/feuilles-dom.ts` : `brancherFeuilles({ app, nomApp, conteneur, lire,
  charger, libelle?, marquer? })`, la barre des feuilles d'une app (onglets,
  dupliquer, copie indépendante, statut à justifier / étude, détacher,
  champs propres avec retour à l'origine, « Ranger dans un projet… »).
  L'app appelle `barre.signaler()` après chaque saisie.

Le hub (sans compilation) charge une copie de `projets.ts` et
`projets-stockage.ts` sans types, générée par `_banc-local/copier-projets.mjs`.

## Éditeur de dessin

Seule exception à cette règle : l'éditeur de nœuds et de barres, commun à MBT et à
equilibre-statique (`src/editeur.ts` pour la logique pure, `src/editeur-dom.ts`
pour le branchement des événements). Il ne dessine rien et ne garde pas le modèle :
il traduit le pointeur et le clavier en actions ; l'app tient l'état et redessine.

## Classeur Excel (v1.15.0)

`classeurDeCalcul(donnees)` rend le classeur .xlsx d'un calcul, au même format et au
même style dans toutes les apps. L'app ne fournit que des données : les saisies, les
lignes de calcul (formule Excel avec noms définis, valeur du noyau en cache) et les
vérifications. La mise en page vit ici :

- une seule feuille, avec les blocs Données, Calcul et Vérifications sous le cartouche ;
- six colonnes fixes ;
- formules lisibles (`=MIN(t_coh+t_frot+t_arm,t_plaf)`), recalculées par Excel ;
- taux arrondi vers le verdict, et verdict coloré qui suit les données ;
- saisies sur fond bleu pâle, seules modifiables (protection sans mot de passe) ;
- Calibri pour le texte et Consolas pour les nombres, couleurs des jetons communs ;
- impression en A4 portrait, sur une page en largeur, avec en-tête, pied de page et
  sauts de page entre les groupes ;
- aucun texte d'explication.

Un nom qu'Excel lirait comme une référence de cellule, en anglais (A1, R1C1) ou en français
(L1C1 : « L », « l », « c1_F »...), est renommé `v_<nom>` dans les lignes et les formules
(`nomsSursXlsx`, `nomLuCommeReference`) : sans cela, Excel en français refuse d'ouvrir le classeur.

Le générateur refuse, en nommant la fautive :
- une fonction hors de `FONCTIONS_XLSX_PERMISES` ;
- un nom inconnu ;
- un renvoi à une autre feuille ;
- une valeur non finie.

`verifierGabaritXlsx(octets)` sert au test de chaque app, et `nomDeFichierXlsx` donne le
nom du fichier.

**Concordance (v1.16.0).** `ecartsDeConcordance(donnees)` évalue chaque formule à partir
des seules saisies, avec un petit évaluateur aux priorités d'Excel
(`evaluerFormuleXlsx`). Il rend les lignes dont le résultat diffère de la valeur du noyau.
Le test de chaque app exige `[]` : l'Excel dit ainsi la même chose que l'app.

**Valeurs figées (v1.17.0).** Une ligne de calcul sans `formule` est le résultat d'un
calcul itératif (pivot, recherche de cercle, P-delta) : il est écrit comme nombre. Les
formules qui suivent le lisent, et la concordance ne le compare pas. Un classeur qui en
contient une a ses données verrouillées, car les changer rendrait la valeur figée périmée.

Sans dépendance : l'archive ZIP est écrite par `src/xlsx.ts`. La référence de rendu est
la maquette validée le 2026-11-20 (fiche 11.3 de l'étape 11).

## Moteurs et charges par action (v1.18.0)

`src/moteur.ts` fixe ce qui passe d'un moteur de calcul à un outil, et d'une feuille à l'autre
(fiche V0 de l'étape 13).

- **`VerificationMoteur`** : une vérification rendue avec ses données, son chemin de calcul
  (`EtapeCalcul`, avec la formule Excel et l'expression lisible) et les noms de sa sollicitation
  et de sa résistance. `versElementsNote`, `versVerificationNote` et `versClasseur` en tirent la
  note de calcul et le classeur Excel : un moteur les écrit une fois pour tous les outils qui
  l'appellent. Les noms sont uniques sans tenir compte de la casse, comme dans Excel.
  `versClasseur(v, { titre, prefixe, liees })` place plusieurs chemins dans un même classeur :
  `prefixe` (ex. `talon_`) évite les doublons de noms, `liees` fait lire aux formules une donnée
  déjà présente dans le classeur sous un autre nom.
- **`ParAction`** : des valeurs caractéristiques par action (`G`, `P`, `Q_A` à `Q_H`, `S`, `W`,
  `T`, `A`), non combinées. `sommeParAction` additionne plusieurs sources (deux poutres sur un
  poteau), et `versCombinaisons` les met au format du moteur `combinaisons-actions`.

## Liens entre feuilles par action (v1.19.0)

`src/liens.ts` relie les feuilles d'un projet (fiche V0 de l'étape 13, mécanisme B2 de la
fiche 11.2). C'est le cœur pur ; le bouton « ⇠ » de la barre des feuilles viendra ensuite.

- Une feuille **publie** ses sorties par action (`publierSorties` : « Réaction appui B »,
  `{ G: 100, Q_B: 40 }`, en kN).
- Une autre feuille **lie** un groupe de charges à une ou plusieurs sorties de même unité, avec un
  facteur (`lier`). La somme est rangée dans le lien ; l'app la lit et la combine selon sa norme.
- `sortiesProposees` ne propose que la même unité, et rien qui fermerait une boucle ; `lier`
  refuse aussi les boucles.
- **Péremption en cascade** : quand une sortie change, `aRecalculer` signale la feuille qui la
  reçoit et tout ce qui en dépend. `feuillesARecalculer` les rend dans l'ordre (l'amont
  d'abord), et `actualiserLien` réapplique les sources quand l'app rouvre la feuille.
- **Source supprimée** : la dernière valeur appliquée reste, figée. `provenanceDuLien` le dit
  dans la note.

**Dans la barre des feuilles (v1.20.0).** Trois options de `brancherFeuilles` suffisent à une app :

```ts
brancherFeuilles({
  …,
  sorties: () => [{ cle: 'R_B', libelle: 'Réaction appui B', unite: 'kN', parAction: { G: 100, Q_B: 40 } }],
  groupes: [{ cle: 'N_tete', libelle: 'Charges en tête', unite: 'kN' }],
  appliquerLien: (cle, valeur, provenance) => { /* ranger valeur dans le groupe, recalculer */ },
});
```

- `sorties` est relu à chaque enregistrement et publié dans le projet.
- `groupes` fait apparaître le bouton « ⇠ » sous la barre. On y coche une ou plusieurs sorties
  du projet, de même unité, chacune avec un facteur.
- `appliquerLien` reçoit la somme, par action. La barre l'appelle à la liaison et à chaque
  ouverture ou retour sur la feuille, si bien qu'un poteau suit la poutre qui le charge.
- Un onglet dont une source a changé porte la pastille « périmé ».
- `barre.lien(cle)` donne la valeur, la provenance et l'état du lien, à afficher dans l'app et
  dans sa note.

## Infobulles d'aide et colonnes redimensionnables (v1.24.0)

**Infobulles** (`src/aide.ts`, `src/aide-dom.ts`). L'app pose `data-aide="<cle>"` sur le
libellé d'un champ (`<span>` d'un `<label>`, cellule de libellé `<th>` ou `<td>` d'une ligne de tableau (v1.24.1), en-tête de colonne (v1.24.2), libellé frère du champ dans le même conteneur, légende exclue (v1.24.4), `<legend>`) et
appelle une fois `brancherAides(racine, (cle) => texteHtml | undefined)`. Le texte vient du
dictionnaire de l'app, traduit : les tests anglais le contrôlent. Une seule bulle, en
`position: fixed`, sans événements de pointeur, posée sous le libellé (au-dessus s'il manque
de place), jamais sur le champ :

- souris : survol du libellé (250 ms) ;
- clavier : le focus d'un champ montre l'aide de son libellé, `Échap` la ferme ;
- tactile : un toucher sur le libellé ouvre ou ferme l'aide sans activer le champ.

`clesDAide(html)` liste les clés d'une page, pour vérifier que chacune a son texte.

**Colonnes** (`src/colonnes.ts`, `src/colonnes-dom.ts`).
`brancherColonnes(grille, { cle, minimums, actifSi, libelle })` pose des poignées
(`role="separator"`) dans les gouttières d'une grille CSS existante. Glisser, ou flèches au
clavier (Maj : grand pas) ; double-clic ou `Entrée` : largeurs par défaut. Les largeurs se
gardent en fractions dans `localStorage` (`aedificium.colonnes.<cle>`, en `try/catch`). Hors
de `actifSi` (écran étroit), rien n'est appliqué : la mise en page de l'app reste seule.

## Utilisation

Dépendance Git épinglée sur une étiquette, en `devDependencies` : Vite
l'embarque à la construction, aucun outil n'a de dépendance de production.

```json
"devDependencies": { "aedificium-ui": "github:henri421/aedificium-ui#v1.1.0" }
```

Le paquet expose ses sources TypeScript (`exports` → `src/index.ts`) : pas
d'étape de construction, le typage strict du consommateur s'y applique.

## Développement

```bash
npm install
npm test
npm run typecheck
```

## Licence

MIT — voir [LICENSE](LICENSE), sans garantie d'aucune sorte.
