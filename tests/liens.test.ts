import { describe, it, expect } from 'vitest';
import {
  actualiserLien, aRecalculer, ajouterCalcul, ajouterElement, creerProjet, delier, etatLien, exporterProjet,
  feuillesARecalculer, importerProjet, lienDe, lier, provenanceDuLien, publierSorties, sortiesProposees,
  supprimerNoeud, type Projet,
} from '../src/index';

/** Descente de charges type : poutre P1 → poteau C1 → semelle S1, plus une poutre P2. */
function projet() {
  const p: Projet = creerProjet('Essai');
  const calcul = (nom: string, app: string) => {
    const e = ajouterElement(p, null, nom);
    const c = ajouterCalcul(p, e.id, { app, adresse: '', nom: app }, {});
    return { e, c, ref: { calcul: c.id, feuille: c.feuilles[0].id } };
  };
  const p1 = calcul('P1', 'poutres-continues');
  const p2 = calcul('P2', 'poutres-continues');
  const c1 = calcul('C1', 'colonne-ec2');
  const s1 = calcul('S1', 'fondations-superficielles');
  publierSorties(p1.c, p1.ref.feuille, [{ cle: 'R_B', libelle: 'Réaction appui B', unite: 'kN', parAction: { G: 100, Q_B: 40 } }]);
  publierSorties(p2.c, p2.ref.feuille, [{ cle: 'R_A', libelle: 'Réaction appui A', unite: 'kN', parAction: { G: 50, S: 10 } }]);
  return { p, p1, p2, c1, s1 };
}

describe('liens par action entre feuilles', () => {
  it('somme de deux poutres sur un poteau, avec facteur', () => {
    const { p, p1, p2, c1 } = projet();
    const v = lier(p, c1.ref, 'N_tete', 'kN', [
      { ...p1.ref, sortie: 'R_B' },
      { ...p2.ref, sortie: 'R_A', facteur: 2 },
    ]);
    expect(v).toEqual({ G: 200, Q_B: 40, S: 20 });
    expect(etatLien(p, lienDe(p, c1.ref, 'N_tete')!)).toBe('a-jour');
  });

  it('un calcul sans nom est designe par son app dans la provenance', () => {
    const { p, p1, c1 } = projet();
    p1.c.nom = '';
    expect(sortiesProposees(p, c1.ref, 'kN').find((s) => s.sortie.cle === 'R_B')!.provenance).toBe('P1 › poutres-continues › Feuille 1');
    lier(p, c1.ref, 'N_tete', 'kN', [{ ...p1.ref, sortie: 'R_B' }]);
    expect(provenanceDuLien(p, lienDe(p, c1.ref, 'N_tete')!)).toEqual(['P1 › poutres-continues › Feuille 1 › Réaction appui B']);
  });

  it('refuse une unite differente et propose seulement la meme unite', () => {
    const { p, p1, c1 } = projet();
    publierSorties(p1.c, p1.ref.feuille, [{ cle: 'M', libelle: 'Moment', unite: 'kN·m', parAction: { G: 3 } }]);
    expect(() => lier(p, c1.ref, 'N_tete', 'kN', [{ ...p1.ref, sortie: 'M' }])).toThrow(/en kN·m, le groupe attend des kN/);
    expect(sortiesProposees(p, c1.ref, 'kN').map((s) => s.sortie.cle)).toEqual(['R_A']);
  });

  it('refuse un lien qui fermerait une boucle, et ne le propose pas', () => {
    const { p, p1, c1 } = projet();
    publierSorties(c1.c, c1.ref.feuille, [{ cle: 'N_pied', libelle: 'Effort en pied', unite: 'kN', parAction: { G: 100 } }]);
    lier(p, c1.ref, 'N_tete', 'kN', [{ ...p1.ref, sortie: 'R_B' }]);
    expect(() => lier(p, p1.ref, 'appui', 'kN', [{ ...c1.ref, sortie: 'N_pied' }])).toThrow(/fermerait une boucle/);
    expect(sortiesProposees(p, p1.ref, 'kN').map((s) => s.sortie.cle)).not.toContain('N_pied');
    expect(() => lier(p, c1.ref, 'x', 'kN', [{ ...c1.ref, sortie: 'N_pied' }])).toThrow();
  });

  it('cascade : changer Q de la poutre rend le poteau puis la semelle a recalculer', () => {
    const { p, p1, c1, s1 } = projet();
    lier(p, c1.ref, 'N_tete', 'kN', [{ ...p1.ref, sortie: 'R_B' }]);
    publierSorties(c1.c, c1.ref.feuille, [{ cle: 'N_pied', libelle: 'Effort en pied', unite: 'kN', parAction: { G: 105, Q_B: 40 } }]);
    lier(p, s1.ref, 'charges', 'kN', [{ ...c1.ref, sortie: 'N_pied' }]);
    expect(feuillesARecalculer(p)).toEqual([]);

    publierSorties(p1.c, p1.ref.feuille, [{ cle: 'R_B', libelle: 'Réaction appui B', unite: 'kN', parAction: { G: 100, Q_B: 60 } }]);
    expect(aRecalculer(p, c1.ref)).toBe(true);
    expect(aRecalculer(p, s1.ref)).toBe(true);
    expect(feuillesARecalculer(p)).toEqual([c1.ref, s1.ref]);
    expect(provenanceDuLien(p, lienDe(p, c1.ref, 'N_tete')!)).toEqual(['P1 › poutres-continues › Feuille 1 › Réaction appui B (à actualiser)']);

    // Reouverture du poteau : il relit ses sources, recalcule et republie.
    expect(actualiserLien(p, c1.ref, 'N_tete').valeur).toEqual({ G: 100, Q_B: 60 });
    publierSorties(c1.c, c1.ref.feuille, [{ cle: 'N_pied', libelle: 'Effort en pied', unite: 'kN', parAction: { G: 105, Q_B: 60 } }]);
    expect(aRecalculer(p, c1.ref)).toBe(false);
    expect(feuillesARecalculer(p)).toEqual([s1.ref]);
    expect(actualiserLien(p, s1.ref, 'charges').valeur).toEqual({ G: 105, Q_B: 60 });
    expect(feuillesARecalculer(p)).toEqual([]);
  });

  it('source supprimee : derniere valeur figee et signalee', () => {
    const { p, p1, c1 } = projet();
    lier(p, c1.ref, 'N_tete', 'kN', [{ ...p1.ref, sortie: 'R_B' }]);
    supprimerNoeud(p, p1.e.id);
    const l = lienDe(p, c1.ref, 'N_tete')!;
    expect(etatLien(p, l)).toBe('source-supprimee');
    const r = actualiserLien(p, c1.ref, 'N_tete');
    expect(r.valeur).toEqual({ G: 100, Q_B: 40 });
    expect(r.figees).toHaveLength(1);
    expect(provenanceDuLien(p, l)[0]).toMatch(/source supprimée : dernière valeur figée/);
  });

  it('delier rend la derniere valeur appliquee', () => {
    const { p, p1, c1 } = projet();
    lier(p, c1.ref, 'N_tete', 'kN', [{ ...p1.ref, sortie: 'R_B' }]);
    expect(delier(p, c1.ref, 'N_tete')).toEqual({ G: 100, Q_B: 40 });
    expect(lienDe(p, c1.ref, 'N_tete')).toBeNull();
    expect(delier(p, c1.ref, 'N_tete')).toBeNull();
  });

  it('les liens et sorties survivent a l export et a l import', () => {
    const { p, p1, c1 } = projet();
    lier(p, c1.ref, 'N_tete', 'kN', [{ ...p1.ref, sortie: 'R_B' }]);
    const q = importerProjet(exporterProjet(p));
    expect(lienDe(q, c1.ref, 'N_tete')!.valeur).toEqual({ G: 100, Q_B: 40 });
    expect(etatLien(q, lienDe(q, c1.ref, 'N_tete')!)).toBe('a-jour');
  });

  it('publier refuse une cle en double, une unite vide, une action inconnue', () => {
    const { p1 } = projet();
    const f = p1.ref.feuille;
    expect(() => publierSorties(p1.c, f, [{ cle: 'a', libelle: 'a', unite: 'kN', parAction: {} }, { cle: 'a', libelle: 'b', unite: 'kN', parAction: {} }])).toThrow(/deux fois/);
    expect(() => publierSorties(p1.c, f, [{ cle: 'a', libelle: 'a', unite: ' ', parAction: {} }])).toThrow(/unité manquante/);
    expect(() => publierSorties(p1.c, f, [{ cle: 'a', libelle: 'a', unite: 'kN', parAction: { Q: 1 } }])).toThrow(/Q n'est pas une action connue/);
  });
});
