/**
 * Ce que rend un moteur de calcul de la suite, et ce qui circule entre les feuilles
 * (fiche V0, tâche T1).
 *
 * - Une vérification rend son **chemin de calcul** (`VerificationMoteur`). La note de calcul et
 *   le classeur Excel s'en déduisent une fois par moteur, et non une fois par outil.
 * - Les charges passent d'une feuille à l'autre **par action** (`ParAction`), non combinées :
 *   c'est la feuille qui reçoit qui les combine, selon sa norme et son annexe.
 */
import { nombreAffiche, tauxAffiche } from './format';
import { langueCourante } from './langue';
import type { ElementNote, VerificationNote } from './note';
import type { GroupeXlsx, LigneCalculXlsx, LigneDonneeXlsx, VerificationXlsx } from './xlsx-gabarit';

// --- Vérification rendue par un moteur ------------------------------------------

/** Échelle d'affichage d'une grandeur dans la note (règle des trois décimales). */
export interface AffichageNote {
  facteur: number;
  unite: string;
  /** Décimales affichées (3 par défaut), indépendantes de celles du classeur. */
  decimales?: number;
}

/** Une donnée d'entrée d'une vérification (une ligne saisissable du classeur). */
export interface DonneeMoteur {
  grandeur: string;
  symbole: string;
  /** Nom défini Excel (règles de la fiche 11.3). */
  nom: string;
  valeur: number;
  unite: string;
  decimales?: number;
  source?: string;
  /** Affichage dans la note seulement (le classeur garde la valeur brute), par exemple ρ en % : { facteur: 100, unite: '%' }. */
  affichage?: AffichageNote;
}

/** Une étape du chemin de calcul. */
export interface EtapeCalcul {
  grandeur: string;
  symbole: string;
  /** Nom défini Excel. */
  nom: string;
  valeur: number;
  unite: string;
  decimales?: number;
  clause?: string;
  /** Formule Excel sur les noms, sans « = ». Absente : valeur figée (calcul itératif). */
  formule?: string;
  /** Expression lisible pour la note, par exemple « 0,9 d ». */
  expression?: string;
  /** Affichage dans la note seulement (le classeur garde la valeur brute), par exemple ρ en % : { facteur: 100, unite: '%' }. */
  affichage?: AffichageNote;
}

export interface VerificationMoteur {
  nom: string;
  clause: string;
  unite: string;
  donnees: readonly DonneeMoteur[];
  /** Dans l'ordre du calcul. */
  etapes: readonly EtapeCalcul[];
  /** Nom (donnée ou étape) de la sollicitation de calcul. */
  sollicitation: string;
  /** Nom (donnée ou étape) de la résistance de calcul. */
  resistance: string;
  /** Alertes : bornes, domaine d'emploi. */
  messages: readonly string[];
}

function valeurDe(v: VerificationMoteur, nom: string): number {
  const l = [...v.donnees, ...v.etapes].find((x) => x.nom === nom);
  if (!l) throw new Error(`Vérification « ${v.nom} » : ${nom} n'est ni une donnée ni une étape.`);
  return l.valeur;
}

/** Contrôle la cohérence d'une vérification : noms uniques, nombres finis, termes connus. */
export function controlerVerification(v: VerificationMoteur): void {
  const vus = new Set<string>();
  for (const l of [...v.donnees, ...v.etapes]) {
    // Excel ne distingue pas les majuscules dans les noms definis : v_Rd_c et V_Rd_c sont le meme nom.
    const cle = l.nom.toLowerCase();
    if (vus.has(cle)) throw new Error(`Vérification « ${v.nom} » : le nom ${l.nom} est employé deux fois (Excel ignore la casse).`);
    vus.add(cle);
    if (!Number.isFinite(l.valeur)) throw new Error(`Vérification « ${v.nom} » : ${l.symbole} n'est pas un nombre fini.`);
  }
  valeurDe(v, v.sollicitation);
  valeurDe(v, v.resistance);
}

/** Taux de travail sollicitation / résistance (Infinity si la résistance est nulle). */
export function tauxVerification(v: VerificationMoteur): number {
  const Ed = valeurDe(v, v.sollicitation);
  const Rd = valeurDe(v, v.resistance);
  return Rd > 0 ? Ed / Rd : Infinity;
}

/** Ligne de verdict de la note de calcul. */
export function versVerificationNote(v: VerificationMoteur): VerificationNote {
  const taux = tauxVerification(v);
  return { nom: v.nom, taux, ok: taux <= 1, clause: v.clause };
}

const nombre = (x: number, d = 3): string => nombreAffiche(x, d);

const EXPOSANTS: Readonly<Record<string, string>> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '/': 'ᐟ', '-': '⁻' };
const enExposant = (t: string): string => [...t].map((c) => EXPOSANTS[c] ?? c).join('');

/**
 * Expression telle qu'elle s'affiche : puissances en exposant (« k^(3/2) » → « k³ᐟ² »,
 * « d^2 » → « d² »), et point decimal en anglais (« 0,9 d » → « 0.9 d »).
 */
export function expressionAffichee(expression: string): string {
  let t = expression
    .replace(/\^\((-?\d+(?:\/\d+)?)\)/g, (_, e: string) => enExposant(e))
    .replace(/\^(-?\d+)(?![\d,.])/g, (_, e: string) => enExposant(e));
  if (langueCourante() === 'en') t = t.replace(/(\d),(\d)/g, '$1.$2');
  return t;
}

const echapperRegex = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Bornes provisoires d'une valeur substituée (caractères de contrôle, absents des expressions). */
const OUVRE = '\u0001';
const FERME = '\u0002';

/**
 * Expression avec les valeurs à la place des symboles, par exemple « 0,9 d » → « 0,9 · 450 ».
 * Un symbole n'est remplacé qu'entier : `k` ne touche ni `k_1` ni `f_ck`, `V_Rd,c` ne touche pas
 * `V_Rd,c,a`. La multiplication implicite (juxtaposition) devient « · ». Rend '' si aucun symbole
 * de l'expression n'est connu.
 */
export function substitution(expression: string, lignes: readonly { symbole: string; valeur: number; decimales?: number; affichage?: AffichageNote }[]): string {
  const parLongueur = [...lignes].filter((l) => l.symbole.trim() !== '').sort((a, b) => b.symbole.length - a.symbole.length);
  let t = expression;
  let remplace = false;
  for (const l of parLongueur) {
    const motif = new RegExp(String.raw`(?<![\p{L}\p{N}_,${OUVRE}])` + echapperRegex(l.symbole) + String.raw`(?![\p{L}\p{N}_${FERME}]|,\p{L})`, 'gu');
    const texte = nombre(Math.abs(l.valeur) * (l.affichage?.facteur ?? 1), l.affichage ? l.affichage.decimales ?? 3 : l.decimales) + (l.affichage ? ` ${l.affichage.unite}` : '');
    const affiche = l.valeur < 0 ? `(−${texte})` : texte;
    t = t.replace(motif, () => { remplace = true; return OUVRE + affiche + FERME; });
  }
  if (!remplace) return '';
  t = t.replace(new RegExp(String.raw`([\p{N})\]${FERME}])\s+(?=[${OUVRE}(\[√\p{N}])`, 'gu'), '$1 · ');
  return expressionAffichee(t.replace(new RegExp(`[${OUVRE}${FERME}]`, 'g'), ''));
}

/** Étapes de la note de calcul (section « Calculs et vérifications »). */
export function versElementsNote(v: VerificationMoteur): ElementNote[] {
  const lignes = [...v.donnees, ...v.etapes];
  const etapes: ElementNote[] = v.etapes.map((e) => ({
    type: 'etape',
    formule: e.expression ? `${e.symbole} = ${expressionAffichee(e.expression)}` : e.symbole,
    substituee: e.expression ? substitution(e.expression, lignes) : '',
    resultat: `${nombre(e.valeur * (e.affichage?.facteur ?? 1), e.affichage ? e.affichage.decimales ?? 3 : e.decimales)} ${e.affichage?.unite ?? e.unite}`.trim(),
    clause: e.clause,
  }));
  const taux = tauxVerification(v);
  etapes.push({ type: 'texte', texte: `${v.nom} : taux ${tauxAffiche(taux)} (${v.clause}).` });
  for (const m of v.messages) etapes.push({ type: 'texte', texte: m });
  return etapes;
}

/** Options de `versClasseur`, pour placer plusieurs chemins dans un même classeur. */
export interface OptionsClasseur {
  /** Titre des groupes et nom de la vérification (par défaut `v.nom`). */
  titre?: string;
  /** Préfixe ajouté à tous les noms du chemin (ex. `talon_`), pour éviter les doublons. */
  prefixe?: string;
  /**
   * Données du chemin déjà présentes dans le classeur sous un autre nom (nom du chemin → nom du
   * classeur). Elles sont retirées du groupe de données et les formules lisent le nom donné.
   */
  liees?: Readonly<Record<string, string>>;
}

/** Renomme les noms connus d'une formule, sans toucher aux fonctions ni aux nombres. */
function renommer(formule: string, noms: ReadonlyMap<string, string>): string {
  return formule.replace(/\b[A-Za-z_][A-Za-z0-9_]*\b/g, (m) => noms.get(m) ?? m);
}

/** Groupes et vérification du classeur Excel (fiche 11.3), prêts pour `ClasseurCalcul`. */
export function versClasseur(v: VerificationMoteur, options: OptionsClasseur = {}): {
  donnees: GroupeXlsx<LigneDonneeXlsx>;
  calcul: GroupeXlsx<LigneCalculXlsx>;
  verification: VerificationXlsx;
} {
  controlerVerification(v);
  const titre = options.titre ?? v.nom;
  const prefixe = options.prefixe ?? '';
  const liees = options.liees ?? {};
  for (const n of Object.keys(liees)) {
    if (!v.donnees.some((d) => d.nom === n)) throw new Error(`${n} n'est pas une donnée de « ${v.nom} ».`);
  }
  const noms = new Map<string, string>();
  for (const l of [...v.donnees, ...v.etapes]) noms.set(l.nom, liees[l.nom] ?? prefixe + l.nom);
  const nom = (n: string): string => noms.get(n) ?? n;
  return {
    donnees: {
      titre,
      lignes: v.donnees.filter((d) => !(d.nom in liees)).map((d) => ({
        grandeur: d.grandeur, symbole: d.symbole, nom: nom(d.nom), valeur: d.valeur, unite: d.unite,
        decimales: d.decimales, source: d.source,
      })),
    },
    calcul: {
      titre,
      lignes: v.etapes.map((e) => ({
        grandeur: e.grandeur, symbole: e.symbole, nom: nom(e.nom), formule: e.formule === undefined ? undefined : renommer(e.formule, noms), valeur: e.valeur,
        unite: e.unite, decimales: e.decimales, clause: e.clause,
      })),
    },
    verification: {
      nom: titre,
      sollicitation: nom(v.sollicitation),
      resistance: nom(v.resistance),
      unite: v.unite,
      valeurSollicitation: valeurDe(v, v.sollicitation),
      valeurResistance: valeurDe(v, v.resistance),
      clause: v.clause,
    },
  };
}

// --- Charges par action ------------------------------------------------------------

/**
 * Actions qui circulent entre les feuilles. Liste fermée : `Q_A` à `Q_H` sont les catégories
 * d'exploitation du tableau A1.1 de l'EN 1990, `S` la neige, `W` le vent, `T` la température,
 * `P` la précontrainte et `A` une action accidentelle.
 */
export type CleAction =
  | 'G' | 'P'
  | 'Q_A' | 'Q_B' | 'Q_C' | 'Q_D' | 'Q_E' | 'Q_F' | 'Q_G' | 'Q_H'
  | 'S' | 'W' | 'T' | 'A';

export interface DefinitionAction {
  cle: CleAction;
  libelle: string;
  nature: 'permanente' | 'variable' | 'accidentelle';
  /** Catégorie de combinaisons-actions (`Categorie`), pour les variables. La neige vaut `neige` (site à 1000 m au plus) : la feuille qui reçoit peut la changer. */
  categorie?: string;
}

export const ACTIONS: readonly DefinitionAction[] = [
  { cle: 'G', libelle: 'Permanentes', nature: 'permanente' },
  { cle: 'P', libelle: 'Précontrainte', nature: 'permanente' },
  { cle: 'Q_A', libelle: 'Exploitation, catégorie A (habitation)', nature: 'variable', categorie: 'A' },
  { cle: 'Q_B', libelle: 'Exploitation, catégorie B (bureaux)', nature: 'variable', categorie: 'B' },
  { cle: 'Q_C', libelle: 'Exploitation, catégorie C (réunion)', nature: 'variable', categorie: 'C' },
  { cle: 'Q_D', libelle: 'Exploitation, catégorie D (commerces)', nature: 'variable', categorie: 'D' },
  { cle: 'Q_E', libelle: 'Exploitation, catégorie E (stockage)', nature: 'variable', categorie: 'E' },
  { cle: 'Q_F', libelle: 'Exploitation, catégorie F (véhicules ≤ 30 kN)', nature: 'variable', categorie: 'F' },
  { cle: 'Q_G', libelle: 'Exploitation, catégorie G (véhicules 30 à 160 kN)', nature: 'variable', categorie: 'G' },
  { cle: 'Q_H', libelle: 'Exploitation, catégorie H (toitures)', nature: 'variable', categorie: 'H' },
  { cle: 'S', libelle: 'Neige', nature: 'variable', categorie: 'neige' },
  { cle: 'W', libelle: 'Vent', nature: 'variable', categorie: 'vent' },
  { cle: 'T', libelle: 'Température', nature: 'variable', categorie: 'temperature' },
  { cle: 'A', libelle: 'Accidentelle', nature: 'accidentelle' },
];

const CLES = new Set<string>(ACTIONS.map((a) => a.cle));

/** Valeurs caractéristiques par action, par exemple `{ G: 120, Q_B: 45, S: 18 }`. */
export type ParAction<T = number> = Partial<Record<CleAction, T>>;

/** Lève si une clé n'est pas une action connue ou si une valeur n'est pas un nombre fini. */
export function controlerParAction(p: ParAction, contexte = 'Charges'): void {
  for (const [cle, v] of Object.entries(p)) {
    if (!CLES.has(cle)) throw new Error(`${contexte} : ${cle} n'est pas une action connue (${[...CLES].join(', ')}).`);
    if (!Number.isFinite(v)) throw new Error(`${contexte} : la valeur de ${cle} n'est pas un nombre fini.`);
  }
}

/** Somme de plusieurs apports par action, chacun multiplié par son facteur (signe, nombre d'appuis). */
export function sommeParAction(apports: readonly { valeurs: ParAction; facteur?: number }[]): ParAction {
  const somme: ParAction = {};
  for (const { valeurs, facteur = 1 } of apports) {
    controlerParAction(valeurs);
    if (!Number.isFinite(facteur)) throw new Error(`Charges : le facteur ${facteur} n'est pas un nombre fini.`);
    for (const [cle, v] of Object.entries(valeurs) as [CleAction, number][]) somme[cle] = (somme[cle] ?? 0) + facteur * v;
  }
  return somme;
}

/**
 * Actions et effets au format de combinaisons-actions (`genererCombinaisons`, `combinerEffets`),
 * pour une grandeur unique. Les actions nulles sont omises.
 */
export function versCombinaisons(p: ParAction): {
  actions: Array<{ id: string; nom: string; nature: DefinitionAction['nature']; categorie?: string; peutEtreFavorable?: boolean }>;
  effets: Record<string, number[]>;
} {
  controlerParAction(p);
  const actions = [];
  const effets: Record<string, number[]> = {};
  for (const a of ACTIONS) {
    const v = p[a.cle];
    if (v === undefined || v === 0) continue;
    actions.push(a.nature === 'permanente'
      ? { id: a.cle, nom: a.libelle, nature: a.nature, peutEtreFavorable: false }
      : a.nature === 'variable'
        ? { id: a.cle, nom: a.libelle, nature: a.nature, categorie: a.categorie }
        : { id: a.cle, nom: a.libelle, nature: a.nature });
    effets[a.cle] = [v];
  }
  return { actions, effets };
}
