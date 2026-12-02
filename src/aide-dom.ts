/**
 * aedificium-ui — infobulles d'aide des champs : branchement DOM (v1.24.0).
 *
 * Une seule bulle par branchement, en `position: fixed` et sans evenements de
 * pointeur : elle ne prend jamais le focus et ne recouvre jamais le champ en
 * cours de saisie. Ecouteurs delegues sur la racine : les tableaux que l'app
 * regenere gardent leur aide sans nouveau branchement.
 *
 * - souris : survol du libelle, apres un court delai ;
 * - clavier : le focus d'un champ montre l'aide de son libelle, Echap la ferme ;
 * - tactile : un toucher sur le libelle ouvre ou ferme l'aide, sans activer le
 *   champ (sinon le clavier virtuel recouvrirait la bulle).
 */

import { placerBulle } from './aide';

/** Styles de l'aide, injectes une fois. Jetons communs, avec repli. */
export const STYLE_AIDE = `
[data-aide] {
  cursor: help;
  text-decoration: underline dotted var(--bordure, #c8c6c0);
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
}
[data-aide]:hover { text-decoration-color: var(--accent, #1e5aa8); }
.aide-bulle {
  position: fixed;
  z-index: 1000;
  box-sizing: border-box;
  max-width: min(24rem, calc(100vw - 12px));
  padding: 0.5rem 0.65rem;
  border: 1px solid var(--bordure, #c8c6c0);
  border-left: 3px solid var(--accent, #1e5aa8);
  border-radius: var(--rayon, 4px);
  background: var(--surface, #fff);
  color: var(--texte-doux, #4a4842);
  box-shadow: 0 2px 10px rgb(0 0 0 / 12%);
  font: 400 0.8rem/1.45 var(--sans, system-ui, sans-serif);
  letter-spacing: normal;
  text-align: left;
  text-transform: none;
  white-space: normal;
  pointer-events: none;
}
.aide-bulle[hidden] { display: none; }
.aide-bulle p { margin: 0; }
.aide-bulle p + p { margin-top: 0.35rem; }
@media print { .aide-bulle { display: none !important; } }
`;

const ID_STYLE = 'aedificium-aide-style';
const CHAMPS = 'input, select, textarea';
/** Un focus qui suit de si pres un clic ou un toucher vient du pointeur, pas du clavier (ms). */
const FOCUS_POINTEUR = 600;

let compteur = 0;

/** Injecte les styles de l'aide dans le document, une seule fois. */
function injecterStyle(doc: Document): void {
  if (doc.getElementById(ID_STYLE)) return;
  const style = doc.createElement('style');
  style.id = ID_STYLE;
  style.textContent = STYLE_AIDE;
  (doc.head ?? doc.documentElement).appendChild(style);
}

/**
 * Libelle a aide d'un champ : un ancetre `[data-aide]`, sinon le `[data-aide]`
 * de son `<label>`, sinon un libelle frere `[data-aide]` du meme conteneur, sinon la cellule de libelle `[data-aide]` de sa ligne de tableau,
 * sinon l'en-tete `[data-aide]` de sa colonne.
 * L'aide d'un `<legend>` ne se montre qu'au survol : elle n'est pas celle de
 * chaque champ du groupe.
 */
export function libelleDuChamp(champ: Element): Element | null {
  const direct = champ.closest('[data-aide]');
  if (direct) return direct;
  const label = champ.closest('label');
  const dansLabel = label?.querySelector('[data-aide]');
  if (dansLabel) return dansLabel;
  // Libelle frere dans le meme conteneur hors tableau (ligne « libelle, G, Q »), v1.24.3.
  if (!champ.closest('td, th')) {
    const frere = champ.parentElement?.querySelector(':scope > [data-aide]:not(legend)');
    if (frere) return frere;
  }
  // En-tete de ligne : `th`, ou premiere cellule `td` qui porte le libelle (v1.24.1).
  const ligne = champ.closest('tr')?.querySelector('th[data-aide], td[data-aide]');
  if (ligne) return ligne;
  // En-tete de colonne (v1.24.2) : la cellule de meme rang dans la premiere ligne de `thead`.
  const cellule = champ.closest('td, th') as HTMLTableCellElement | null;
  const tete = cellule?.closest('table')?.tHead?.rows[0];
  const entete = cellule && tete ? tete.cells[cellule.cellIndex] : undefined;
  return entete?.hasAttribute('data-aide') ? entete : null;
}

/**
 * Branche les infobulles sous `racine`. `texte(cle)` rend le HTML de l'aide
 * (texte de l'app, deja sur) ou `undefined` : rien ne s'affiche alors.
 */
export function brancherAides(
  racine: HTMLElement,
  texte: (cle: string) => string | undefined,
  options: { delai?: number } = {},
): { detacher(): void; fermer(): void } {
  const doc = racine.ownerDocument;
  const fenetre = doc.defaultView ?? window;
  const delai = options.delai ?? 250;
  injecterStyle(doc);

  const bulle = doc.createElement('div');
  bulle.className = 'aide-bulle';
  bulle.id = `aide-bulle-${++compteur}`;
  bulle.setAttribute('role', 'tooltip');
  bulle.hidden = true;
  doc.body.appendChild(bulle);

  type Mode = 'survol' | 'focus' | 'toucher';
  let courant: { libelle: Element; champ: Element | null; mode: Mode; decrit: string | null } | null = null;
  let minuterie: ReturnType<typeof setTimeout> | null = null;
  let dernierPointeur = -Infinity;
  let toucherAvale: Element | null = null;

  const annulerMinuterie = (): void => {
    if (minuterie !== null) clearTimeout(minuterie);
    minuterie = null;
  };

  const fermer = (): void => {
    annulerMinuterie();
    if (!courant) return;
    const { champ, decrit } = courant;
    if (champ) {
      if (decrit === null) champ.removeAttribute('aria-describedby');
      else champ.setAttribute('aria-describedby', decrit);
    }
    courant = null;
    bulle.hidden = true;
    bulle.innerHTML = '';
  };

  const montrer = (libelle: Element, champ: Element | null, mode: Mode): void => {
    const cle = libelle.getAttribute('data-aide') ?? '';
    const contenu = cle ? texte(cle) : undefined;
    if (!contenu) return;
    fermer();
    bulle.innerHTML = contenu;
    bulle.hidden = false;
    let decrit: string | null = null;
    if (champ) {
      decrit = champ.getAttribute('aria-describedby');
      champ.setAttribute('aria-describedby', decrit ? `${decrit} ${bulle.id}` : bulle.id);
    }
    courant = { libelle, champ, mode, decrit };
    placer();
  };

  /** Place la bulle pres de l'ancre courante ; rappele au defilement et au redimensionnement. */
  const placer = (): void => {
    if (!courant) return;
    const { libelle, champ } = courant;
    // Ancre : le libelle, et au clavier la ligne du champ, pour ne jamais le couvrir.
    const a = libelle.getBoundingClientRect();
    const c = champ?.getBoundingClientRect();
    const ancre = c
      ? { left: Math.min(a.left, c.left), top: Math.min(a.top, c.top), right: Math.max(a.right, c.right), bottom: Math.max(a.bottom, c.bottom) }
      : a;
    const p = placerBulle(
      ancre,
      { largeur: bulle.offsetWidth, hauteur: bulle.offsetHeight },
      { largeur: fenetre.innerWidth, hauteur: fenetre.innerHeight },
    );
    bulle.style.left = `${p.x}px`;
    bulle.style.top = `${p.y}px`;
    bulle.dataset.cote = p.dessus ? 'dessus' : 'dessous';
  };

  const libelleSous = (cible: EventTarget | null): Element | null => {
    if (!(cible instanceof fenetre.Element)) return null;
    const l = cible.closest('[data-aide]');
    return l && racine.contains(l) ? l : null;
  };

  const surOver = (ev: Event): void => {
    const e = ev as PointerEvent;
    if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const libelle = libelleSous(e.target);
    if (!libelle || courant?.libelle === libelle) return;
    annulerMinuterie();
    if (delai <= 0) montrer(libelle, null, 'survol');
    else minuterie = setTimeout(() => montrer(libelle, null, 'survol'), delai);
  };

  const surOut = (ev: Event): void => {
    const e = ev as PointerEvent;
    const libelle = libelleSous(e.target);
    if (!libelle) return;
    const vers = e.relatedTarget;
    if (vers instanceof fenetre.Node && libelle.contains(vers)) return;
    annulerMinuterie();
    if (courant?.mode === 'survol' && courant.libelle === libelle) fermer();
  };

  // Sur le document, en capture : un toucher hors de la racine ferme aussi la bulle.
  const surDown = (ev: Event): void => {
    const e = ev as PointerEvent;
    dernierPointeur = Date.now();
    if (e.pointerType !== 'touch') return;
    const libelle = libelleSous(e.target);
    if (!libelle) {
      if (courant) fermer();
      return;
    }
    toucherAvale = libelle;
    if (courant?.libelle === libelle) fermer();
    else montrer(libelle, null, 'toucher');
  };

  // Le clic qui suit un toucher sur le libelle n'active pas le champ du <label>.
  const surClic = (ev: Event): void => {
    if (!toucherAvale) return;
    const libelle = libelleSous(ev.target);
    if (libelle === toucherAvale) ev.preventDefault();
    toucherAvale = null;
  };

  const surFocusIn = (ev: Event): void => {
    const champ = ev.target;
    if (!(champ instanceof fenetre.Element) || !champ.matches(CHAMPS)) return;
    if (Date.now() - dernierPointeur < FOCUS_POINTEUR) return;
    const libelle = libelleDuChamp(champ);
    if (libelle && racine.contains(libelle)) montrer(libelle, champ, 'focus');
  };

  const surFocusOut = (ev: Event): void => {
    if (courant?.mode === 'focus' && courant.champ === ev.target) fermer();
  };

  const surTouche = (ev: Event): void => {
    if ((ev as KeyboardEvent).key === 'Escape' && courant) fermer();
  };

  // Le defilement qui suit un focus clavier ne doit pas fermer l'aide : elle suit son champ.
  const surDefilement = (): void => placer();

  racine.addEventListener('pointerover', surOver);
  racine.addEventListener('pointerout', surOut);
  racine.addEventListener('click', surClic, true);
  racine.addEventListener('focusin', surFocusIn);
  racine.addEventListener('focusout', surFocusOut);
  doc.addEventListener('pointerdown', surDown, true);
  doc.addEventListener('keydown', surTouche, true);
  doc.addEventListener('scroll', surDefilement, true);
  fenetre.addEventListener('resize', surDefilement);

  return {
    fermer,
    detacher(): void {
      fermer();
      racine.removeEventListener('pointerover', surOver);
      racine.removeEventListener('pointerout', surOut);
      racine.removeEventListener('click', surClic, true);
      racine.removeEventListener('focusin', surFocusIn);
      racine.removeEventListener('focusout', surFocusOut);
      doc.removeEventListener('pointerdown', surDown, true);
      doc.removeEventListener('keydown', surTouche, true);
      doc.removeEventListener('scroll', surDefilement, true);
      fenetre.removeEventListener('resize', surDefilement);
      bulle.remove();
    },
  };
}
