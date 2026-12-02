// @vitest-environment jsdom
/**
 * Infobulles d'aide, branchement DOM (v1.24.0) : survol, clavier, tactile, Echap.
 * Tournent en CI et avec `npx vitest` (jsdom absent du banc local).
 */

import { afterEach, describe, expect, it } from 'vitest';
import { brancherAides, libelleDuChamp } from '../src/index';

const TEXTES: Record<string, string> = {
  H: 'Hauteur <em>retenue</em>.',
  phasage: 'Calcul par phases.',
  kDelta: 'Rapport tan δ / tan φ.',
  groupe: 'Aide du groupe.',
};

let detacher: (() => void) | null = null;
afterEach(() => {
  detacher?.();
  detacher = null;
  document.body.innerHTML = '';
});

function monter(): { racine: HTMLElement; fermer(): void } {
  document.body.innerHTML = `<form id="f">
    <fieldset><legend data-aide="groupe">Groupe</legend>
    <label><span data-aide="H">Hauteur H</span><input id="h" data-champ="H"></label>
    <label class="coche"><input id="c" type="checkbox"> <span data-aide="phasage">Calcul phasé</span></label>
    <label><span data-aide="inconnue">Sans texte</span><input id="x"></label>
    <table><tr><th scope="row" data-aide="kDelta">k</th><td><input id="k1"></td><td><input id="k2"></td></tr></table>
    <table><tr><td data-aide="H">V (kN)</td><td><input id="v"></td></tr></table>
    <table><thead><tr><th data-aide="kDelta">k</th><th>sans aide</th></tr></thead><tbody><tr><td><input id="col1"></td><td><input id="col2"></td></tr></tbody></table>
    <div class="trois"><span data-aide="H">H (kN)</span><input id="hg"><input id="hq"></div>
    <div><input id="libre"></div></fieldset></form><p id="dehors">dehors</p>`;
  const racine = document.getElementById('f') as HTMLElement;
  const b = brancherAides(racine, (cle) => TEXTES[cle], { delai: 0 });
  detacher = b.detacher;
  return { racine, fermer: b.fermer };
}

const bulle = (): HTMLElement => document.querySelector('.aide-bulle') as HTMLElement;
const el = (s: string): HTMLElement => document.querySelector(s) as HTMLElement;
const pointeur = (cible: Element, type: string, pointerType: string, relatedTarget: Element | null = null): boolean =>
  cible.dispatchEvent(new window.PointerEvent(type, { bubbles: true, cancelable: true, pointerType, relatedTarget }));

describe('brancherAides', () => {
  it('une bulle role tooltip, masquee, et un style injecte une seule fois', () => {
    monter();
    expect(bulle().getAttribute('role')).toBe('tooltip');
    expect(bulle().hidden).toBe(true);
    const autre = brancherAides(document.body, () => undefined);
    expect(document.querySelectorAll('#aedificium-aide-style')).toHaveLength(1);
    autre.detacher();
  });

  it('survol a la souris : montre le texte, sortie : ferme', () => {
    monter();
    pointeur(el('[data-aide="H"]'), 'pointerover', 'mouse');
    expect(bulle().hidden).toBe(false);
    expect(bulle().innerHTML).toBe('Hauteur <em>retenue</em>.');
    pointeur(el('[data-aide="H"]'), 'pointerout', 'mouse', el('#dehors'));
    expect(bulle().hidden).toBe(true);
  });

  it('survol d une legende : son aide', () => {
    monter();
    pointeur(el('legend'), 'pointerover', 'mouse');
    expect(bulle().textContent).toBe('Aide du groupe.');
  });

  it('cle sans texte : rien', () => {
    monter();
    pointeur(el('[data-aide="inconnue"]'), 'pointerover', 'mouse');
    expect(bulle().hidden).toBe(true);
  });

  it('focus au clavier : aide du libelle, aria-describedby pose puis rendu', () => {
    monter();
    const h = el('#h');
    h.setAttribute('aria-describedby', 'avant');
    h.focus();
    expect(bulle().hidden).toBe(false);
    expect(bulle().textContent).toBe('Hauteur retenue.');
    expect(h.getAttribute('aria-describedby')).toBe(`avant ${bulle().id}`);
    h.blur();
    expect(bulle().hidden).toBe(true);
    expect(h.getAttribute('aria-describedby')).toBe('avant');
  });

  it('focus d une cellule de tableau : aide de l en-tete de ligne', () => {
    monter();
    el('#k2').focus();
    expect(bulle().textContent).toBe('Rapport tan δ / tan φ.');
    el('#k2').blur();
    expect(el('#k2').hasAttribute('aria-describedby')).toBe(false);
  });

  it('champ sans libelle a aide, legende comprise : rien au focus', () => {
    monter();
    el('#libre').focus();
    expect(bulle().hidden).toBe(true);
  });

  it('focus qui suit un clic : pas de bulle', () => {
    monter();
    pointeur(el('#h'), 'pointerdown', 'mouse');
    el('#h').focus();
    expect(bulle().hidden).toBe(true);
  });

  it('Echap ferme', () => {
    monter();
    el('#h').focus();
    el('#h').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(bulle().hidden).toBe(true);
  });

  it('tactile : un toucher ouvre sans activer la case, un second ferme, un toucher ailleurs ferme', () => {
    monter();
    const libelle = el('[data-aide="phasage"]');
    const c = el('#c') as HTMLInputElement;
    pointeur(libelle, 'pointerdown', 'touch');
    libelle.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(bulle().hidden).toBe(false);
    expect(c.checked).toBe(false);
    pointeur(libelle, 'pointerdown', 'touch');
    expect(bulle().hidden).toBe(true);
    pointeur(libelle, 'pointerdown', 'touch');
    expect(bulle().hidden).toBe(false);
    pointeur(el('#dehors'), 'pointerdown', 'touch');
    expect(bulle().hidden).toBe(true);
  });

  it('clic a la souris sur le libelle : la case s active normalement', () => {
    monter();
    const libelle = el('[data-aide="phasage"]');
    pointeur(libelle, 'pointerdown', 'mouse');
    libelle.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    expect((el('#c') as HTMLInputElement).checked).toBe(true);
  });

  it('libelleDuChamp', () => {
    monter();
    expect(libelleDuChamp(el('#h'))?.getAttribute('data-aide')).toBe('H');
    expect(libelleDuChamp(el('#c'))?.getAttribute('data-aide')).toBe('phasage');
    expect(libelleDuChamp(el('#k1'))?.getAttribute('data-aide')).toBe('kDelta');
    expect(libelleDuChamp(el('#v'))?.getAttribute('data-aide')).toBe('H');
    expect(libelleDuChamp(el('#col1'))?.getAttribute('data-aide')).toBe('kDelta');
    expect(libelleDuChamp(el('#col2'))).toBeNull();
    expect(libelleDuChamp(el('#hq'))?.getAttribute('data-aide')).toBe('H');
    expect(libelleDuChamp(el('#libre'))).toBeNull();
  });

  it('detacher retire la bulle et les ecouteurs', () => {
    monter();
    detacher?.();
    detacher = null;
    expect(document.querySelector('.aide-bulle')).toBeNull();
    el('#h').focus();
    expect(document.querySelector('.aide-bulle')).toBeNull();
  });
});
