import { describe, it, expect } from 'vitest';
import {
  ACTIONS, controlerParAction, controlerVerification, ecartsDeConcordance, sommeParAction, tauxVerification,
  definirLangue, expressionAffichee, substitution, versClasseur, versCombinaisons, versElementsNote, versVerificationNote,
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
    expect(n[0]).toEqual({ type: 'etape', formule: 'z = 0,9 d', substituee: '0,9 · 250', resultat: '225 mm', clause: undefined });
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

  it('classeur : deux chemins prefixes et une donnee liee, concordance intacte', () => {
    const cartouche = { titre: 'Essai', projet: 'P', element: 'E', outil: 'essai', version: '0.0.0', norme: 'EN 1992-1-1', date: '2026-11-29' };
    const a = versClasseur(v(100), { prefixe: 'patin_', titre: 'Tranchant, patin', liees: { d: 'd_app' } });
    const b = versClasseur(v(130), { prefixe: 'talon_', titre: 'Tranchant, talon' });
    expect(a.donnees.lignes.map((l) => l.nom)).toEqual(['patin_v_Rdc', 'patin_V_Ed']);
    expect(a.calcul.lignes.map((l) => l.formule)).toEqual(['0.9*d_app', 'patin_v_Rdc*1000*d_app/1000']);
    expect(a.verification).toMatchObject({ nom: 'Tranchant, patin', sollicitation: 'patin_V_Ed', resistance: 'patin_V_Rd_c' });
    const c: ClasseurCalcul = {
      cartouche,
      donnees: [{ titre: 'App', lignes: [{ grandeur: 'Hauteur utile', symbole: 'd', nom: 'd_app', valeur: 250, unite: 'mm' }] }, a.donnees, b.donnees],
      calcul: [a.calcul, b.calcul], verifications: [a.verification, b.verification],
    };
    expect(ecartsDeConcordance(c)).toEqual([]);
    expect(() => versClasseur(v(), { liees: { X: 'y' } })).toThrow(/X n'est pas une donnée/);
  });
});

describe('substitution des valeurs dans une expression', () => {
  const l = [
    { symbole: 'k', valeur: 1.667, decimales: 3 },
    { symbole: 'k_1', valeur: 0.15 },
    { symbole: 'f_ck', valeur: 25 },
    { symbole: 'V_Rd,c', valeur: 70 },
    { symbole: 'V_Rd,c,a', valeur: 60 },
    { symbole: 'd', valeur: 450 },
    { symbole: 'σ_cp', valeur: -1.2 },
    { symbole: 'cot θ', valeur: 2.5 },
  ];
  it('symboles entiers seulement, multiplication implicite en point median', () => {
    expect(substitution('0,035 k^(3/2) √f_ck', l)).toBe('0,035 · 1,667³ᐟ² · √25');
    expect(substitution('1 + √(200 / d) ≤ 2', l)).toBe('1 + √(200 / 450) ≤ 2');
    expect(substitution('max(V_Rd,c,a ; V_Rd,c)', l)).toBe('max(60 ; 70)');
    expect(substitution('[k (100 f_ck)^(1/3) + k_1 σ_cp] d', l)).toBe('[1,667 · (100 · 25)¹ᐟ³ + 0,15 · (−1,2)] · 450');
    expect(substitution('d cot θ / 2', l)).toBe('450 · 2,5 / 2');
  });
  it('aucun symbole connu : chaine vide', () => {
    expect(substitution('x + y', l)).toBe('');
  });
});

describe('expression affichee', () => {
  it('puissances en exposant, jamais de chapeau', () => {
    expect(expressionAffichee('0,035 k^(3/2) √f_ck')).toBe('0,035 k³ᐟ² √f_ck');
    expect(expressionAffichee('(100 ρ_l f_ck)^(1/3)')).toBe('(100 ρ_l f_ck)¹ᐟ³');
    expect(expressionAffichee('b d^2 / 6')).toBe('b d² / 6');
  });
  it('point decimal en anglais, y compris dans la substitution', () => {
    definirLangue('en');
    try {
      expect(expressionAffichee('0,6 (1 − f_ck / 250)')).toBe('0.6 (1 − f_ck / 250)');
      expect(substitution('0,9 d', [{ symbole: 'd', valeur: 437.5 }])).toBe('0.9 · 437.5');
      expect(substitution('max(V_Rd,c,a ; V_Rd,c)', [{ symbole: 'V_Rd,c,a', valeur: 1.25 }, { symbole: 'V_Rd,c', valeur: 2 }])).toBe('max(1.25 ; 2)');
    } finally {
      definirLangue('fr');
    }
  });
});

describe('affichage d une grandeur a l echelle (trois decimales)', () => {
  it('rho en % dans la substitution et le resultat, valeur brute pour le classeur', () => {
    const v: VerificationMoteur = {
      nom: 'Essai', clause: '§6.2.2', unite: 'kN', sollicitation: 'V_Ed', resistance: 'V_Rd_c', messages: [],
      donnees: [
        { grandeur: 'A', symbole: 'A_sl', nom: 'A_sl', valeur: 1340, unite: 'mm²' },
        { grandeur: 'V', symbole: 'V_Ed', nom: 'V_Ed', valeur: 10, unite: 'kN' },
      ],
      etapes: [
        { grandeur: 'rho', symbole: 'ρ_l', nom: 'rho_l', valeur: 0.0053612, unite: '', decimales: 5, formule: 'A_sl/250000', expression: 'A_sl / 250000', affichage: { facteur: 100, unite: '%' } },
        { grandeur: 'V', symbole: 'V_Rd,c', nom: 'V_Rd_c', valeur: 12, unite: 'kN', formule: 'rho_l*2238.8', expression: '2238,8 ρ_l' },
      ],
    };
    const e = versElementsNote(v).flatMap((x) => (x.type === 'etape' ? [x] : []));
    expect(e[0].resultat).toBe('0,536 %');
    expect(e[1].substituee).toBe('2238,8 · 0,536 %');
    expect(versClasseur(v).calcul.lignes[0].valeur).toBe(0.0053612);
    expect(versClasseur(v).calcul.lignes[0].decimales).toBe(5);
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
