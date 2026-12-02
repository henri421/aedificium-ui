/**
 * Infobulles d'aide, partie pure (v1.24.0) : place de la bulle et cles d'une page.
 * Valeurs calculees a la main.
 */

import { describe, expect, it } from 'vitest';
import { clesDAide, placerBulle } from '../src/index';

const VUE = { largeur: 1000, hauteur: 800 };
const BULLE = { largeur: 300, hauteur: 100 };

describe('placerBulle', () => {
  it('sous l ancre, alignee a gauche, a 6 px', () => {
    expect(placerBulle({ left: 100, top: 200, right: 300, bottom: 220 }, BULLE, VUE)).toEqual({ x: 100, y: 226, dessus: false });
  });

  it('au-dessus quand elle deborderait en bas et tient au-dessus', () => {
    // dessous : 800 - 6 - 756 = 38 < 100 ; dessus : 730 - 12 = 718 >= 100 -> y = 730 - 6 - 100 = 624
    expect(placerBulle({ left: 100, top: 730, right: 300, bottom: 750 }, BULLE, VUE)).toEqual({ x: 100, y: 624, dessus: true });
  });

  it('ne tient nulle part : cote le plus spacieux, jamais au-dessus du bord', () => {
    const vue = { largeur: 1000, hauteur: 150 };
    // dessous : 150 - 6 - 106 = 38 ; dessus : 80 - 12 = 68 -> dessus, y = max(6, 80 - 6 - 100) = 6
    expect(placerBulle({ left: 10, top: 80, right: 50, bottom: 100 }, BULLE, vue)).toEqual({ x: 10, y: 6, dessus: true });
    // dessous plus spacieux : reste dessous
    expect(placerBulle({ left: 10, top: 20, right: 50, bottom: 30 }, BULLE, vue).dessus).toBe(false);
  });

  it('ramenee dans la vue a droite et a gauche', () => {
    expect(placerBulle({ left: 900, top: 10, right: 990, bottom: 30 }, BULLE, VUE).x).toBe(694); // 1000 - 6 - 300
    expect(placerBulle({ left: -40, top: 10, right: 10, bottom: 30 }, BULLE, VUE).x).toBe(6);
    // plus large que la vue : collee a la marge gauche
    expect(placerBulle({ left: 50, top: 10, right: 90, bottom: 30 }, { largeur: 1200, hauteur: 50 }, VUE).x).toBe(6);
  });
});

describe('clesDAide', () => {
  it('dans l ordre, sans doublon ni cle vide', () => {
    const html = `<label><span data-aide="H">H</span><input></label>
      <th scope="row" data-aide="kDeltaA">k</th><span data-aide="">x</span><span data-aide="H">H</span>
      <span data-aidex="faux">y</span>`;
    expect(clesDAide(html)).toEqual(['H', 'kDeltaA']);
  });
});
