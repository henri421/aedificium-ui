/**
 * aedificium-ui — infobulles d'aide des champs : partie PURE (v1.24.0).
 *
 * L'app pose `data-aide="<cle>"` sur le libelle d'un champ ; le texte vient de
 * son dictionnaire (traduit, donc controle par ses tests anglais). Ici, ce qui
 * se calcule sans DOM : la place de la bulle et la liste des cles d'une page.
 */

/** Rectangle d'ancrage, en pixels de la fenetre (comme `getBoundingClientRect`). */
export interface RectAide {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Taille en pixels. */
export interface TailleAide {
  largeur: number;
  hauteur: number;
}

/**
 * Position de la bulle (coin haut gauche, en pixels de la fenetre).
 *
 * Sous l'ancre par defaut ; au-dessus si elle deborderait en bas et tient
 * au-dessus ; sinon du cote qui a le plus de place. Jamais par-dessus l'ancre :
 * l'ancre est le libelle et son champ, qu'il faut garder visibles pendant la
 * saisie. Horizontalement, alignee a gauche de l'ancre et ramenee dans la vue.
 */
export function placerBulle(
  ancre: RectAide,
  bulle: TailleAide,
  vue: TailleAide,
  marge = 6,
): { x: number; y: number; dessus: boolean } {
  const placeDessous = vue.hauteur - marge - (ancre.bottom + marge);
  const placeDessus = ancre.top - marge - marge;
  let dessus = false;
  if (bulle.hauteur > placeDessous) dessus = bulle.hauteur <= placeDessus || placeDessus > placeDessous;
  const y = dessus ? Math.max(marge, ancre.top - marge - bulle.hauteur) : ancre.bottom + marge;
  const xMax = vue.largeur - marge - bulle.largeur;
  const x = Math.max(marge, Math.min(ancre.left, xMax));
  return { x, y, dessus };
}

/**
 * Cles `data-aide` d'un fragment HTML, dans l'ordre et sans doublon. Sert aux
 * tests des apps : chaque cle des pages doit avoir un texte dans chaque langue.
 */
export function clesDAide(html: string): string[] {
  const cles: string[] = [];
  for (const m of html.matchAll(/\sdata-aide\s*=\s*"([^"]*)"/g)) {
    if (m[1] !== '' && !cles.includes(m[1])) cles.push(m[1]);
  }
  return cles;
}
