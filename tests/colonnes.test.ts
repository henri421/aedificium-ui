/**
 * Colonnes redimensionnables, partie pure (v1.24.0). Valeurs calculees a la main.
 */

import { describe, expect, it } from 'vitest';
import {
  deplacerFrontiere,
  gabaritColonnes,
  lireFractions,
  pistesCalculees,
  positionsDesPoignees,
  versFractions,
} from '../src/index';

const MIN = [200, 150, 200];

describe('deplacerFrontiere', () => {
  it('transfere la largeur entre deux voisines, somme conservee', () => {
    expect(deplacerFrontiere([384, 500, 384], 1, -100, MIN)).toEqual([384, 400, 484]);
    expect(deplacerFrontiere([384, 500, 384], 0, 50, MIN)).toEqual([434, 450, 384]);
  });

  it('bute sur les minimums', () => {
    expect(deplacerFrontiere([384, 500, 384], 1, -1000, MIN)).toEqual([384, 150, 734]);
    expect(deplacerFrontiere([384, 500, 384], 1, 1000, MIN)).toEqual([384, 684, 200]);
  });

  it('inchange si deja sous les minimums, frontiere hors bornes ou delta non fini', () => {
    expect(deplacerFrontiere([100, 100, 384], 0, 10, MIN)).toEqual([100, 100, 384]);
    expect(deplacerFrontiere([384, 500, 384], 2, 10, MIN)).toEqual([384, 500, 384]);
    expect(deplacerFrontiere([384, 500, 384], 0, Number.NaN, MIN)).toEqual([384, 500, 384]);
  });
});

describe('fractions et gabarit', () => {
  it('fractions arrondies a 1e-4', () => {
    expect(versFractions([250, 500, 250])).toEqual([0.25, 0.5, 0.25]);
    expect(versFractions([1, 1, 1])).toEqual([0.3333, 0.3333, 0.3333]);
    expect(versFractions([0, 0])).toEqual([0.5, 0.5]);
  });

  it('gabarit minmax(px, fr)', () => {
    expect(gabaritColonnes([0.25, 0.5, 0.25], MIN)).toBe('minmax(200px, 0.25fr) minmax(150px, 0.5fr) minmax(200px, 0.25fr)');
    expect(gabaritColonnes([0.33333333, 0.66666667], [199.6, 0])).toBe('minmax(200px, 0.3333fr) minmax(0px, 0.6667fr)');
  });

  it('lecture de la memoire', () => {
    expect(lireFractions('[0.2,0.3,0.5]', 3)).toEqual([0.2, 0.3, 0.5]);
    expect(lireFractions('[1,1,2]', 3)).toEqual([0.25, 0.25, 0.5]);
    expect(lireFractions(null, 3)).toBeNull();
    expect(lireFractions('pas du json', 3)).toBeNull();
    expect(lireFractions('[0.5,0.5]', 3)).toBeNull();
    expect(lireFractions('[0.5,0,0.5]', 3)).toBeNull();
    expect(lireFractions('[0.5,"a",0.5]', 3)).toBeNull();
    expect(lireFractions('{"a":1}', 3)).toBeNull();
  });
});

describe('mesure de la grille', () => {
  it('poignees au milieu des gouttieres', () => {
    // retrait 20, gouttiere 16 : 20 + 384 + 8 = 412 ; 412 + 8 + 500 + 8 = 928
    expect(positionsDesPoignees([384, 500, 384], 16, 20)).toEqual([412, 928]);
    expect(positionsDesPoignees([300], 16, 0)).toEqual([]);
  });

  it('pistes calculees en px seulement', () => {
    expect(pistesCalculees('384px 512.5px 384px')).toEqual([384, 512.5, 384]);
    expect(pistesCalculees(' 100px  200px ')).toEqual([100, 200]);
    expect(pistesCalculees('24rem 1fr')).toBeNull();
    expect(pistesCalculees('none')).toBeNull();
    expect(pistesCalculees('')).toBeNull();
  });
});
