/**
 * aedificium-ui — colonnes redimensionnables : partie PURE (v1.24.0).
 *
 * Les largeurs se manipulent en pixels pendant un glissement, et se gardent en
 * FRACTIONS (somme 1) : elles suivent ainsi la largeur de la fenetre. Le gabarit
 * applique a la grille borne chaque colonne par son minimum en pixels.
 */

/** Pas des fleches sur une poignee (px), et avec Maj. */
export const PAS_COLONNE = 16;
export const PAS_COLONNE_LARGE = 64;

/**
 * Deplace la frontiere `i` (entre les colonnes i et i+1) de `delta` pixels.
 * La somme des deux colonnes est conservee et chacune garde son minimum ; un
 * deplacement impossible rend les largeurs inchangees.
 */
export function deplacerFrontiere(largeurs: number[], i: number, delta: number, minimums: number[]): number[] {
  const r = [...largeurs];
  if (!(i >= 0 && i < largeurs.length - 1) || !Number.isFinite(delta)) return r;
  const bas = (minimums[i] ?? 0) - largeurs[i];
  const haut = largeurs[i + 1] - (minimums[i + 1] ?? 0);
  if (bas > haut) return r;
  const d = Math.min(haut, Math.max(bas, delta));
  r[i] = largeurs[i] + d;
  r[i + 1] = largeurs[i + 1] - d;
  return r;
}

/** Largeurs en fractions de leur somme, arrondies a 1e-4. */
export function versFractions(largeurs: number[]): number[] {
  const somme = largeurs.reduce((s, l) => s + l, 0);
  if (!(somme > 0)) return largeurs.map(() => 1 / largeurs.length);
  return largeurs.map((l) => Math.round((l / somme) * 1e4) / 1e4);
}

/** Valeur de `grid-template-columns` : `minmax(<min>px, <f>fr)` par colonne. */
export function gabaritColonnes(fractions: number[], minimums: number[]): string {
  return fractions.map((f, i) => `minmax(${Math.max(0, Math.round(minimums[i] ?? 0))}px, ${Number(f.toFixed(4))}fr)`).join(' ');
}

/**
 * Fractions memorisees, ou `null` si la valeur est absente, illisible, de
 * mauvaise longueur, ou contient une fraction non positive. Rendues normees.
 */
export function lireFractions(json: string | null, n: number): number[] | null {
  if (json === null) return null;
  let v: unknown;
  try {
    v = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(v) || v.length !== n || n < 2) return null;
  if (!v.every((x) => typeof x === 'number' && Number.isFinite(x) && x > 0)) return null;
  return versFractions(v as number[]);
}

/**
 * Abscisse du milieu de chaque gouttiere, depuis le bord gauche de la grille :
 * `debut` est son retrait gauche (padding), `ecart` la gouttiere entre colonnes.
 */
export function positionsDesPoignees(pistes: number[], ecart: number, debut: number): number[] {
  const x: number[] = [];
  let cumul = debut;
  for (let i = 0; i < pistes.length - 1; i += 1) {
    cumul += pistes[i];
    x.push(cumul + ecart / 2);
    cumul += ecart;
  }
  return x;
}

/**
 * Pistes calculees d'une grille, lues dans `getComputedStyle(...).gridTemplateColumns`
 * (« 384px 512.5px 384px »). `null` si une piste n'est pas en pixels.
 */
export function pistesCalculees(valeur: string): number[] | null {
  const morceaux = valeur.trim().split(/\s+/).filter((m) => m !== '');
  if (morceaux.length === 0) return null;
  const pistes: number[] = [];
  for (const m of morceaux) {
    const r = /^(\d+(?:\.\d+)?)px$/.exec(m);
    if (!r) return null;
    pistes.push(Number(r[1]));
  }
  return pistes;
}
