// @vitest-environment jsdom
/**
 * Colonnes redimensionnables, branchement DOM (v1.24.0). La mesure de la
 * grille est injectee (jsdom ne calcule pas de mise en page).
 */

import { afterEach, describe, expect, it } from 'vitest';
import { brancherColonnes, cleColonnes, type MesureGrille } from '../src/index';

const MIN = [200, 150, 200];
const CLE = cleColonnes('essai');

function memoire(init: Record<string, string> = {}): Storage & { donnees: Record<string, string> } {
  const donnees = { ...init };
  return {
    donnees,
    getItem: (k: string) => (k in donnees ? donnees[k] : null),
    setItem: (k: string, v: string) => {
      donnees[k] = v;
    },
    removeItem: (k: string) => {
      delete donnees[k];
    },
  } as unknown as Storage & { donnees: Record<string, string> };
}

let detacher: (() => void) | null = null;
afterEach(() => {
  detacher?.();
  detacher = null;
  document.body.innerHTML = '';
});

function monter(stockage: Storage | null, mesure: MesureGrille | null = { pistes: [384, 500, 384], ecart: 16, debut: 20 }, actifSi?: string) {
  document.body.innerHTML = '<main><section></section><div></div><section></section></main>';
  const grille = document.querySelector('main') as HTMLElement;
  let m = mesure;
  const b = brancherColonnes(grille, { cle: 'essai', minimums: MIN, stockage, mesurer: () => m, actifSi, libelle: 'Redimensionner' });
  detacher = b.detacher;
  const poignees = [...grille.querySelectorAll('.poignee-colonne')] as HTMLElement[];
  return { grille, poignees, b, changerMesure: (x: MesureGrille | null) => (m = x) };
}

const touche = (p: HTMLElement, key: string, shiftKey = false) =>
  p.dispatchEvent(new window.KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));

describe('brancherColonnes', () => {
  it('n - 1 separateurs accessibles, places au milieu des gouttieres', () => {
    const { poignees, grille } = monter(memoire());
    expect(poignees).toHaveLength(2);
    for (const p of poignees) {
      expect(p.getAttribute('role')).toBe('separator');
      expect(p.getAttribute('aria-orientation')).toBe('vertical');
      expect(p.getAttribute('aria-label')).toBe('Redimensionner');
      expect(p.tabIndex).toBe(0);
      expect(p.hidden).toBe(false);
    }
    expect(poignees.map((p) => p.style.left)).toEqual(['412px', '928px']);
    expect(grille.style.gridTemplateColumns).toBe('');
    expect(grille.classList.contains('colonnes-redim')).toBe(true);
  });

  it('largeurs memorisees appliquees au branchement ; memoire illisible ignoree', () => {
    const { grille } = monter(memoire({ [CLE]: '[0.25,0.25,0.5]' }));
    expect(grille.style.gridTemplateColumns).toBe('minmax(200px, 0.25fr) minmax(150px, 0.25fr) minmax(200px, 0.5fr)');
    detacher?.();
    const autre = monter(memoire({ [CLE]: '[0.5,0.5]' }));
    expect(autre.grille.style.gridTemplateColumns).toBe('');
  });

  it('fleches : frontiere deplacee, gabarit applique et memorise ; Maj : grand pas', () => {
    const s = memoire();
    const { poignees, grille } = monter(s);
    touche(poignees[1], 'ArrowLeft');
    // [384, 484, 400] / 1268
    expect(grille.style.gridTemplateColumns).toBe('minmax(200px, 0.3028fr) minmax(150px, 0.3817fr) minmax(200px, 0.3155fr)');
    expect(JSON.parse(s.donnees[CLE])).toEqual([0.3028, 0.3817, 0.3155]);
    touche(poignees[0], 'ArrowRight', true);
    // depuis la mesure injectee [384, 500, 384] : [448, 436, 384]
    expect(JSON.parse(s.donnees[CLE])).toEqual([0.3533, 0.3438, 0.3028]);
  });

  it('glisser : gabarit suivi pendant le geste, memorise au lacher', () => {
    const s = memoire();
    const { poignees, grille } = monter(s);
    const p = poignees[1];
    p.dispatchEvent(new window.PointerEvent('pointerdown', { button: 0, clientX: 900, pointerId: 1, bubbles: true }));
    p.dispatchEvent(new window.PointerEvent('pointermove', { clientX: 800, pointerId: 1, bubbles: true }));
    expect(grille.style.gridTemplateColumns).toBe('minmax(200px, 0.3028fr) minmax(150px, 0.3155fr) minmax(200px, 0.3817fr)');
    expect(s.donnees[CLE]).toBeUndefined();
    p.dispatchEvent(new window.PointerEvent('pointerup', { pointerId: 1, bubbles: true }));
    expect(JSON.parse(s.donnees[CLE])).toEqual([0.3028, 0.3155, 0.3817]);
    expect(document.documentElement.classList.contains('colonnes-glisse')).toBe(false);
  });

  it('double-clic ou Entree : largeurs par defaut, memoire effacee', () => {
    const s = memoire({ [CLE]: '[0.25,0.25,0.5]' });
    const { poignees, grille } = monter(s);
    poignees[0].dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    expect(grille.style.gridTemplateColumns).toBe('');
    expect(s.donnees[CLE]).toBeUndefined();
    touche(poignees[0], 'ArrowRight');
    expect(s.donnees[CLE]).toBeDefined();
    touche(poignees[0], 'Enter');
    expect(grille.style.gridTemplateColumns).toBe('');
    expect(s.donnees[CLE]).toBeUndefined();
  });

  it('memoire qui leve : aucune exception, redimensionnement pour la seance', () => {
    const casse = {
      getItem: () => {
        throw new Error('interdit');
      },
      setItem: () => {
        throw new Error('plein');
      },
      removeItem: () => {
        throw new Error('interdit');
      },
    } as unknown as Storage;
    const { poignees, grille } = monter(casse);
    touche(poignees[0], 'ArrowRight');
    expect(grille.style.gridTemplateColumns).not.toBe('');
    poignees[0].dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
    expect(grille.style.gridTemplateColumns).toBe('');
  });

  it('ecran etroit (media query fausse) : poignees masquees, gabarit de l app conserve', () => {
    const ancien = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      const { poignees, grille } = monter(memoire({ [CLE]: '[0.25,0.25,0.5]' }), undefined, '(min-width: 78.01rem)');
      expect(poignees.every((p) => p.hidden)).toBe(true);
      expect(grille.style.gridTemplateColumns).toBe('');
      touche(poignees[0], 'ArrowRight');
      expect(grille.style.gridTemplateColumns).toBe('');
    } finally {
      window.matchMedia = ancien;
    }
  });

  it('mesure inexploitable (colonnes empilees) : poignees masquees', () => {
    const { poignees, b, changerMesure } = monter(memoire(), { pistes: [800], ecart: 16, debut: 0 });
    expect(poignees.every((p) => p.hidden)).toBe(true);
    changerMesure({ pistes: [384, 500, 384], ecart: 16, debut: 20 });
    b.placer();
    expect(poignees.every((p) => !p.hidden)).toBe(true);
  });

  it('detacher retire les poignees', () => {
    const { grille } = monter(memoire());
    detacher?.();
    detacher = null;
    expect(grille.querySelectorAll('.poignee-colonne')).toHaveLength(0);
  });
});
