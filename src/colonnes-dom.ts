/**
 * aedificium-ui — colonnes redimensionnables : branchement DOM (v1.24.0).
 *
 * Des poignees posees en absolu dans les gouttieres d'une grille CSS existante :
 * elles ne deviennent pas des cellules de la grille, et la mise en page de
 * l'app reste celle de sa feuille de style. Le gabarit choisi est applique en
 * style en ligne, seulement quand `actifSi` est vrai (ecran large) : sur un
 * ecran etroit, ou les colonnes s'empilent, rien ne change.
 */

import {
  PAS_COLONNE,
  PAS_COLONNE_LARGE,
  deplacerFrontiere,
  gabaritColonnes,
  lireFractions,
  pistesCalculees,
  positionsDesPoignees,
  versFractions,
} from './colonnes';

/** Styles des poignees, injectes une fois. */
export const STYLE_COLONNES = `
.colonnes-redim { position: relative; }
.poignee-colonne {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 12px;
  margin-left: -6px;
  z-index: 5;
  cursor: col-resize;
  touch-action: none;
  outline: none;
}
.poignee-colonne::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 5px;
  width: 2px;
  border-radius: 1px;
  background: transparent;
  transition: background 0.12s;
}
.poignee-colonne:hover::after,
.poignee-colonne:focus-visible::after,
.poignee-colonne.glisse::after { background: var(--accent, #1e5aa8); }
.poignee-colonne[hidden] { display: none; }
.colonnes-glisse, .colonnes-glisse * { cursor: col-resize !important; user-select: none !important; }
@media print { .poignee-colonne { display: none !important; } }
`;

const ID_STYLE = 'aedificium-colonnes-style';

/** Mesure d'une grille : pistes (px), gouttiere et retrait gauche. */
export interface MesureGrille {
  pistes: number[];
  ecart: number;
  debut: number;
}

type Stockage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface OptionsColonnes {
  /** Cle de memoire, propre a l'app (`aedificium.colonnes.<cle>`). */
  cle: string;
  /** Largeur minimale de chaque colonne (px) ; leur nombre fixe celui des colonnes. */
  minimums: number[];
  /** Media query qui active le redimensionnement ; absent : toujours actif. */
  actifSi?: string;
  /** Texte de la poignee (aria-label et title), dans la langue de la page. */
  libelle?: string;
  /** Memoire ; par defaut `localStorage`, `null` pour n'en garder aucune. */
  stockage?: Stockage | null;
  /** Mesure de la grille ; par defaut lue dans le style calcule. */
  mesurer?: () => MesureGrille | null;
}

/** Cle de stockage des largeurs d'une app. */
export const cleColonnes = (cle: string): string => `aedificium.colonnes.${cle}`;

function stockageParDefaut(fenetre: Window): Stockage | null {
  try {
    return fenetre.localStorage;
  } catch {
    return null;
  }
}

/**
 * Branche les poignees sur `grille`. Glisser une poignee deplace la frontiere
 * entre deux colonnes voisines ; fleches au clavier ; double-clic ou Entree :
 * largeurs par defaut (style en ligne retire, memoire effacee).
 */
export function brancherColonnes(
  grille: HTMLElement,
  o: OptionsColonnes,
): { detacher(): void; reinitialiser(): void; placer(): void } {
  const doc = grille.ownerDocument;
  const fenetre = doc.defaultView ?? window;
  const n = o.minimums.length;
  const cle = cleColonnes(o.cle);
  const stockage = o.stockage === undefined ? stockageParDefaut(fenetre) : o.stockage;
  const libelle = o.libelle ?? 'Redimensionner les colonnes';

  if (!doc.getElementById(ID_STYLE)) {
    const style = doc.createElement('style');
    style.id = ID_STYLE;
    style.textContent = STYLE_COLONNES;
    (doc.head ?? doc.documentElement).appendChild(style);
  }
  grille.classList.add('colonnes-redim');

  const lire = (): string | null => {
    try {
      return stockage?.getItem(cle) ?? null;
    } catch {
      return null;
    }
  };
  const ecrire = (fractions: number[]): void => {
    try {
      stockage?.setItem(cle, JSON.stringify(fractions));
    } catch {
      /* memoire pleine ou interdite : la largeur vaut pour la seance */
    }
  };
  const effacer = (): void => {
    try {
      stockage?.removeItem(cle);
    } catch {
      /* rien a effacer */
    }
  };

  const mesurer =
    o.mesurer ??
    ((): MesureGrille | null => {
      const cs = fenetre.getComputedStyle(grille);
      const pistes = pistesCalculees(cs.gridTemplateColumns);
      if (!pistes) return null;
      return { pistes, ecart: parseFloat(cs.columnGap) || 0, debut: parseFloat(cs.paddingLeft) || 0 };
    });

  const requete = o.actifSi && typeof fenetre.matchMedia === 'function' ? fenetre.matchMedia(o.actifSi) : null;
  const actif = (): boolean => (requete ? requete.matches : true);

  const poignees: HTMLElement[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    const p = doc.createElement('div');
    p.className = 'poignee-colonne';
    p.setAttribute('role', 'separator');
    p.setAttribute('aria-orientation', 'vertical');
    p.setAttribute('aria-label', libelle);
    p.title = libelle;
    p.tabIndex = 0;
    p.dataset.frontiere = String(i);
    p.hidden = true;
    grille.appendChild(p);
    poignees.push(p);
  }

  /** Mesure exploitable : autant de pistes que de minimums. */
  const mesure = (): MesureGrille | null => {
    const m = mesurer();
    return m && m.pistes.length === n ? m : null;
  };

  const placer = (): void => {
    const m = actif() ? mesure() : null;
    const x = m ? positionsDesPoignees(m.pistes, m.ecart, m.debut) : [];
    poignees.forEach((p, i) => {
      p.hidden = !m;
      if (m) p.style.left = `${Math.round(x[i])}px`;
    });
  };

  const appliquer = (fractions: number[]): void => {
    grille.style.gridTemplateColumns = gabaritColonnes(fractions, o.minimums);
  };

  /** Etat initial ou changement de media query : gabarit memorise si actif, CSS de l'app sinon. */
  const etablir = (): void => {
    const memo = actif() ? lireFractions(lire(), n) : null;
    if (memo) appliquer(memo);
    else grille.style.removeProperty('grid-template-columns');
    placer();
  };

  const reinitialiser = (): void => {
    grille.style.removeProperty('grid-template-columns');
    effacer();
    placer();
  };

  const decaler = (i: number, delta: number, depart?: number[]): number[] | null => {
    const pistes = depart ?? mesure()?.pistes;
    if (!pistes) return null;
    const f = versFractions(deplacerFrontiere(pistes, i, delta, o.minimums));
    appliquer(f);
    placer();
    return f;
  };

  let glisse: { i: number; x0: number; pistes: number[]; poignee: HTMLElement; id: number; fractions: number[] | null } | null = null;

  const surDown = (ev: PointerEvent): void => {
    const p = ev.currentTarget as HTMLElement;
    if (ev.button !== 0 || !actif()) return;
    const m = mesure();
    if (!m) return;
    ev.preventDefault();
    glisse = { i: Number(p.dataset.frontiere), x0: ev.clientX, pistes: m.pistes, poignee: p, id: ev.pointerId, fractions: null };
    try {
      p.setPointerCapture?.(ev.pointerId);
    } catch {
      /* capture refusee : le glissement suit tout de meme */
    }
    p.classList.add('glisse');
    doc.documentElement.classList.add('colonnes-glisse');
  };
  const surMove = (ev: PointerEvent): void => {
    if (!glisse) return;
    glisse.fractions = decaler(glisse.i, ev.clientX - glisse.x0, glisse.pistes);
  };
  const surUp = (): void => {
    if (!glisse) return;
    if (glisse.fractions) ecrire(glisse.fractions);
    glisse.poignee.classList.remove('glisse');
    doc.documentElement.classList.remove('colonnes-glisse');
    glisse = null;
  };
  const surTouche = (ev: KeyboardEvent): void => {
    const p = ev.currentTarget as HTMLElement;
    const i = Number(p.dataset.frontiere);
    if (ev.key === 'Enter') {
      ev.preventDefault();
      reinitialiser();
      return;
    }
    const sens = ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowRight' ? 1 : 0;
    if (!sens || !actif()) return;
    ev.preventDefault();
    const f = decaler(i, sens * (ev.shiftKey ? PAS_COLONNE_LARGE : PAS_COLONNE));
    if (f) ecrire(f);
  };
  const surDouble = (ev: MouseEvent): void => {
    ev.preventDefault();
    reinitialiser();
  };

  for (const p of poignees) {
    p.addEventListener('pointerdown', surDown);
    p.addEventListener('pointermove', surMove);
    p.addEventListener('pointerup', surUp);
    p.addEventListener('pointercancel', surUp);
    p.addEventListener('keydown', surTouche);
    p.addEventListener('dblclick', surDouble);
  }
  const surRequete = (): void => etablir();
  requete?.addEventListener?.('change', surRequete);
  fenetre.addEventListener('resize', placer);
  const observateur = typeof fenetre.ResizeObserver === 'function' ? new fenetre.ResizeObserver(() => placer()) : null;
  observateur?.observe(grille);

  etablir();

  return {
    placer,
    reinitialiser,
    detacher(): void {
      requete?.removeEventListener?.('change', surRequete);
      fenetre.removeEventListener('resize', placer);
      observateur?.disconnect();
      for (const p of poignees) p.remove();
      grille.classList.remove('colonnes-redim');
    },
  };
}
