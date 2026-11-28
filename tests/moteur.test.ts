import { describe, it, expect } from 'vitest';
import {
  ACTIONS, controlerParAction, controlerVerification, ecartsDeConcordance, sommeParAction, tauxVerification,
  versClasseur, versCombinaisons, versElementsNote, versVerificationNote,
  type ClasseurCalcul, type VerificationMoteur,
} from '../src/index';

/** Tranchant d'une dalle, chemin de calcul ecrit a la main (valeurs en dur). */
function tranchant(VEd = 100): VerificationMoteur {
  return {
    nom: 'Effort tranchant sans armatures',
    clause: 'EN 1992-1-1 §6.2.2',
    unite: 'kN',
    donnees: [
      { grandeur: 'Hauteur utile', symbole: 'd', nom: 'd', valeur: 250, unite: 'mm' },
      { grandeur: 'Contrainte resistante', symbole: 'v_Rd,c', nom: 'v_Rd_c', valeur: 0.5, unite: 'MPa' },
      { grandeur: 'Effort tranchant de calcul', symbole: 'V_Ed', nom: 'V_Ed', valeur: VEd, unite: 'kN' },
    ],
    etapes: [
      { grandeur: 'Bras de levier', symbole: 'z', nom: 'z', valeur: 225, unite: 'mm', formule: '0.9*d', expression: '0,9 d' },
      { grandeur: 'Resistance', symbole: 'V_Rd,c', nom: 'V_Rd_c', valeur: 125, unite: 'kN', formule: 'v_Rd_c*1000*d/1000', clause: '(6.2.a)' },
    ],
    sollicitation: 'V_Ed',
    resistance: 'V_Rd_c',
    messages: [],
  };
}

describe('VerificationMoteur', () => {
  it('refuse un nom employe deux fois', () => {
    expect(() => controlerVerification(tranchant())).toThrow(/V_Rd_c est employé deux fois/);
  });

  const v = (VEd = 100): VerificationMoteur => {
    const t = tranchant(VEd);
    return { ...t, donnees: t.donnees.map((d) => (d.nom === 'v_Rd_c' ? { ...d, nom: 'v_Rdc' } : d)), etapes: t.etapes.map((e) => (e.nom === 'V_Rd_c' ? { ...e, formule: 'v_Rdc*1000*d/1000' } : e)) };
  };

  it('taux et verdict', () => {
    expect(tauxVerification(v())).toBeCloseTo(0.8, 12);
    expect(versVerificationNote(v())).toEqual({ nom: 'Effort tranchant sans armatures', taux: 0.8, ok: true, clause: 'EN 1992-1-1 §6.2.2' });
    expect(versVerificationNote(v(130)).ok).toBe(false);
  });

  it('refuse une sollicitation inconnue', () => {
    expect(() => controlerVerification({ ...v(), sollicitation: 'X' })).toThrow(/X n'est ni une donnée ni une étape/);
  });

  it('note : une etape par ligne du chemin, puis le taux', () => {
    const n = versElementsNote(v());
    expect(n).toHaveLength(3);
    expect(n[0]).toEqual({ type: 'etape', formule: 'z = 0,9 d', substituee: '', resultat: '225 mm', clause: undefined });
    expect(n[2].type).toBe('texte');
  });

  it('classeur : concordance des formules avec les valeurs du moteur', () => {
    const g = versClasseur(v());
    const c: ClasseurCalcul = {
      cartouche: { titre: 'Essai', projet: 'P', element: 'E', outil: 'essai', version: '0.0.0', norme: 'EN 1992-1-1', date: '2026-11-29' },
      donnees: [g.donnees], calcul: [g.calcul], verifications: [g.verification],
    };
    expect(ecartsDeConcordance(c)).toEqual([]);
    expect(g.verification).toMatchObject({ sollicitation: 'V_Ed', resistance: 'V_Rd_c', valeurSollicitation: 100, valeurResistance: 125 });
  });
});

describe('charges par action', () => {
  it('liste fermee de 14 actions', () => {
    expect(ACTIONS.map((a) => a.cle)).toEqual(['G', 'P', 'Q_A', 'Q_B', 'Q_C', 'Q_D', 'Q_E', 'Q_F', 'Q_G', 'Q_H', 'S', 'W', 'T', 'A']);
  });

  it('refuse une action inconnue ou une valeur non finie', () => {
    expect(() => controlerParAction({ Q: 3 } as never)).toThrow(/Q n'est pas une action connue/);
    expect(() => controlerParAction({ G: NaN })).toThrow(/G n'est pas un nombre fini/);
  });

  it('somme de deux poutres sur un poteau, avec facteur', () => {
    expect(sommeParAction([
      { valeurs: { G: 100, Q_B: 40 } },
      { valeurs: { G: 50, S: 10 }, facteur: 2 },
    ])).toEqual({ G: 200, Q_B: 40, S: 20 });
  });

  it('format de combinaisons-actions, actions nulles omises', () => {
    const r = versCombinaisons({ G: 100, Q_B: 40, W: 0 });
    expect(r.actions).toEqual([
      { id: 'G', nom: 'Permanentes', nature: 'permanente', peutEtreFavorable: false },
      { id: 'Q_B', nom: 'Exploitation, catégorie B (bureaux)', nature: 'variable', categorie: 'B' },
    ]);
    expect(r.effets).toEqual({ G: [100], Q_B: [40] });
  });
});
