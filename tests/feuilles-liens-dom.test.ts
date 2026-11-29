// @vitest-environment jsdom
/**
 * Barre des feuilles et liens par action (fiche V0, T7) : publier les sorties a l'enregistrement,
 * lier un groupe de charges par le bouton « ⇠ », relire les sources a l'ouverture de la feuille.
 */
import { describe, expect, it } from 'vitest';
import {
  ajouterCalcul, ajouterElement, brancherFeuilles, creerProjet, depotEnMemoire, publierSorties, trouverCalcul,
  type Json, type ParAction,
} from '../src/index';

// jsdom n'a pas toujours showModal / close : de quoi faire tourner les boites.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
}
if (!HTMLDialogElement.prototype.close) {
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement, v?: string) {
    if (v !== undefined) this.returnValue = v;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}

const attendre = async (cond: () => boolean): Promise<void> => {
  for (let i = 0; i < 200 && !cond(); i++) await new Promise((r) => setTimeout(r, 5));
  if (!cond()) throw new Error('condition jamais remplie');
};

async function scene() {
  const depot = depotEnMemoire();
  const p = creerProjet('Essai');
  const eP = ajouterElement(p, null, 'P1');
  const poutre = ajouterCalcul(p, eP.id, { app: 'poutres-continues', adresse: '', nom: 'Poutre' }, {});
  publierSorties(poutre, poutre.feuilles[0].id, [{ cle: 'R_B', libelle: 'Réaction appui B', unite: 'kN', parAction: { G: 100, Q_B: 40 } }]);
  const eC = ajouterElement(p, null, 'C1');
  const poteau = ajouterCalcul(p, eC.id, { app: 'colonne-ec2', adresse: '', nom: 'Poteau' }, { N: {} } as Json);
  await depot.ecrire(p);
  history.replaceState(null, '', `/?projet=${p.id}&calcul=${poteau.id}&feuille=${poteau.feuilles[0].id}`);
  document.body.innerHTML = '<div id="barre"></div>';
  let etat: Json = { N: {} } as Json;
  const recus: { cle: string; valeur: ParAction; provenance: string[] }[] = [];
  const barre = brancherFeuilles({
    app: 'colonne-ec2', nomApp: 'Poteau', conteneur: document.getElementById('barre')!, depot, delai: 0,
    lire: () => etat,
    charger: (d) => { if (d) etat = d; },
    groupes: [{ cle: 'N_tete', libelle: 'Charges en tête', unite: 'kN' }],
    appliquerLien: (cle, valeur, provenance) => {
      recus.push({ cle, valeur, provenance });
      etat = { N: valeur } as Json;
    },
    sorties: () => [{ cle: 'N_pied', libelle: 'Effort en pied', unite: 'kN', parAction: (etat as { N: ParAction }).N as Record<string, number> }],
  });
  await attendre(() => !!document.querySelector('[data-af-lier]'));
  return { depot, p, poutre, poteau, barre, recus };
}

describe('barre des feuilles : liens par action', () => {
  it('lie un groupe par le bouton ⇠, applique la somme et republie', async () => {
    const { depot, p, poteau, barre, recus } = await scene();
    (document.querySelector('[data-af-lier]') as HTMLButtonElement).click();
    await attendre(() => !!document.querySelector('dialog input[type=checkbox]'));
    const d = document.querySelector('dialog') as HTMLDialogElement;
    (d.querySelector('input[type=checkbox]') as HTMLInputElement).checked = true;
    (d.querySelector('input[name=f0]') as HTMLInputElement).value = '2';
    d.close('oui');
    await attendre(() => recus.length === 1);
    expect(recus[0]).toMatchObject({ cle: 'N_tete', valeur: { G: 200, Q_B: 80 } });
    expect(recus[0].provenance[0]).toMatch(/Réaction appui B × 2/);
    await attendre(() => barre.lien('N_tete') !== null);
    expect(barre.lien('N_tete')!.etat).toBe('a-jour');
    // Le poteau republie son effort en pied.
    let f = trouverCalcul((await depot.lire(p.id))!, poteau.id)!.calcul.feuilles[0];
    for (let i = 0; i < 100 && f.sorties?.[0]?.parAction.G !== 200; i++) {
      await new Promise((r) => setTimeout(r, 5));
      f = trouverCalcul((await depot.lire(p.id))!, poteau.id)!.calcul.feuilles[0];
    }
    expect(f.sorties?.[0]).toMatchObject({ cle: 'N_pied', parAction: { G: 200, Q_B: 80 } });
    expect(document.querySelector('.af-liens')!.textContent).toMatch(/Charges en tête/);
  });

  it('au retour sur l onglet, une source changee est relue et appliquee', async () => {
    const { depot, p, poutre, recus } = await scene();
    (document.querySelector('[data-af-lier]') as HTMLButtonElement).click();
    await attendre(() => !!document.querySelector('dialog input[type=checkbox]'));
    const d = document.querySelector('dialog') as HTMLDialogElement;
    (d.querySelector('input[type=checkbox]') as HTMLInputElement).checked = true;
    d.close('oui');
    await attendre(() => recus.length === 1);
    // La poutre change dans un autre onglet.
    const autre = (await depot.lire(p.id))!;
    const k = trouverCalcul(autre, poutre.id)!.calcul;
    publierSorties(k, k.feuilles[0].id, [{ cle: 'R_B', libelle: 'Réaction appui B', unite: 'kN', parAction: { G: 100, Q_B: 60 } }]);
    await depot.ecrire(autre);
    window.dispatchEvent(new Event('focus'));
    await attendre(() => recus.length === 2);
    expect(recus[1].valeur).toEqual({ G: 100, Q_B: 60 });
  });
});
