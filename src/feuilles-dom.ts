/**
 * Barre des feuilles de calcul, commune a toutes les apps (etape 9.5).
 *
 * L'app fournit trois fonctions : lire son etat en JSON, le recharger, et
 * (facultatif) le libelle d'un champ. La barre fait le reste :
 *
 * - ouverte depuis le hub (`?projet=…&calcul=…&feuille=…`), elle affiche le
 *   chemin du calcul et ses feuilles (F1, F2…), et enregistre chaque saisie
 *   dans la feuille courante ; une feuille heritee n'en garde que ce qui
 *   differe de son origine ;
 * - ouverte hors projet, elle propose « Ranger dans un projet… ».
 *
 * Le projet est relu avant chaque ecriture : le hub ou un autre onglet a pu le
 * modifier entre-temps.
 */

import { langueCourante } from './langue';
import {
  ErreurProjet,
  ajouterCalcul,
  ajouterElement,
  champsSurcharges,
  cheminDuNoeud,
  clesDuChemin,
  creerProjet,
  definirStatut,
  detacherFeuille,
  donneesDeFeuille,
  dupliquerFeuille,
  definirVerdict,
  verdictDeFeuille,
  ecrireFeuille,
  type EtatVerdict,
  elements,
  renommer,
  revenirAOrigine,
  supprimerFeuille,
  toucher,
  trouverCalcul,
  trouverFeuille,
  type Calcul,
  type Json,
  type Projet,
} from './projets';
import { depotParDefaut, type DepotProjets } from './projets-stockage';
import { cartoucheDuProjet, type CartoucheProjet } from './cartouche-projet';
import { actualiserLien, aRecalculer, delier, etatLien, lienDe, lier, provenanceDuLien, publierSorties, sortiesProposees } from './liens';
import type { ParAction } from './moteur';
import type { SortiePubliee } from './projets';

/** Un groupe de charges que l'app peut recevoir d'une autre feuille du projet (fiche V0, T7). */
export interface GroupeCharges {
  cle: string;
  libelle: string;
  unite: string;
}

export interface OptionsFeuilles {
  /** Identifiant de l'app : nom de son depot (`mur-en-l`). */
  app: string;
  /** Nom affiche de l'app. */
  nomApp: string;
  /** Element ou dessiner la barre (vide ; la barre le remplit). */
  conteneur: HTMLElement;
  /** Etat complet de l'app, au format de son JSON. */
  lire(): Json;
  /** Recharge l'app ; `null` : valeurs par defaut (calcul cree depuis le hub). */
  charger(donnees: Json | null): void;
  /** Libelle d'un champ, pour la liste des champs propres a une feuille. */
  libelle?(chemin: string): string;
  /** Champs propres a la feuille courante (l'app peut les marquer a l'ecran). */
  marquer?(chemins: string[]): void;
  /** Verdict de l'ecran. Par defaut, lu sur la page (`verdictDepuisPage`). */
  verdict?(): EtatVerdict | null;
  /**
   * Cartouche de la feuille ouverte (nom du projet, repere de l'element),
   * appele a chaque chargement d'une feuille de projet (audit I15). Par
   * defaut, `remplirCartouche` : les champs `input[data-role="projet"]` et
   * `input[data-role="element"]` de la page sont remplis.
   */
  cartouche?(c: CartoucheProjet): void;
  /**
   * Sorties publiees pour les autres feuilles du projet, par action (fiche V0) : relues a
   * chaque enregistrement. Par exemple les reactions d'appui d'une poutre.
   */
  sorties?(): SortiePubliee[];
  /** Groupes de charges que l'app peut recevoir d'autres feuilles (bouton « ⇠ » de la barre). */
  groupes?: readonly GroupeCharges[];
  /**
   * Applique au groupe `cle` les valeurs recues, par action et non combinees ; l'app les
   * combine selon sa norme, recalcule et signale la saisie. Appele a la liaison et a chaque
   * ouverture de la feuille (les sources ont pu changer).
   */
  appliquerLien?(cle: string, valeur: ParAction, provenance: string[]): void;
  /** Adresse du hub (page des projets). */
  adresseHub?: string;
  depot?: DepotProjets;
  /** Delai d'enregistrement apres la derniere saisie (ms). */
  delai?: number;
}

export interface BarreFeuilles {
  /** A appeler apres chaque saisie : la feuille courante sera enregistree. */
  signaler(): void;
  /** Vrai si l'app travaille dans une feuille de projet. */
  dansUnProjet(): boolean;
  /** Enregistre tout de suite la saisie en attente. */
  enregistrer(): Promise<void>;
  /** Cartouche de la feuille de projet ouverte ; null hors projet. */
  cartouche(): CartoucheProjet | null;
  /** Lien du groupe `cle` de la feuille ouverte : valeur appliquee, provenance et etat ; null sans lien. */
  lien(cle: string): { valeur: ParAction; provenance: string[]; etat: 'a-jour' | 'perime' | 'source-supprimee' } | null;
}

/**
 * Remplit les champs de cartouche de la page (`input[data-role="projet"]`,
 * `input[data-role="element"]`) et emet `input` sur chacun, pour que l'app
 * garde la valeur comme si elle avait ete saisie.
 */
export function remplirCartouche(doc: Document, c: CartoucheProjet): void {
  for (const [role, valeur] of [['projet', c.projet], ['element', c.element]] as const) {
    const champ = doc.querySelector<HTMLInputElement>(`input[data-role="${role}"]`);
    if (champ === null || champ.value === valeur) continue;
    champ.value = valeur;
    champ.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

const T = (fr: string, en: string): string => (langueCourante() === 'en' ? en : fr);

const ech = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const STYLE = `
.af-barre{font-family:var(--sans,system-ui,sans-serif);font-size:13px;border:1px solid var(--bordure,#c8c6c0);
  border-radius:var(--rayon,4px);background:var(--surface,#fff);padding:8px 10px;margin:0 0 12px}
.af-chemin{color:var(--texte-faible,#6a6862);font-size:12px;margin-bottom:6px}
.af-chemin{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;justify-content:space-between}
.af-chemin a{color:var(--accent,#1e5aa8)}
.af-aller{display:flex;gap:6px;align-items:center}
.af-aller select{font:inherit;font-size:12px;padding:2px 4px;border:1px solid var(--bordure,#c8c6c0);border-radius:var(--rayon-petit,3px);max-width:280px}
.af-onglets{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.af-onglet{font:inherit;padding:4px 10px;border:1px solid var(--bordure,#c8c6c0);border-radius:var(--rayon-petit,3px);
  background:var(--surface-appui,#f2f1ec);color:var(--texte,#1a1a1a);cursor:pointer;display:inline-flex;gap:6px;align-items:baseline}
.af-onglet[aria-selected="true"]{background:var(--accent-doux,#eaf1f9);border-color:var(--accent,#1e5aa8);font-weight:600}
.af-onglet .af-origine{color:var(--texte-faible,#6a6862);font-weight:400;font-size:11px}
.af-onglet.af-etude{font-style:italic}
.af-pastille{display:inline-block;min-width:1.2em;margin-right:4px;font-weight:700;text-align:center}
.af-v-ok{color:var(--ok,#2e7d4f)}.af-v-alerte{color:var(--alerte,#b26a00)}.af-v-ko{color:var(--refus,#b3261e)}.af-v-perime{color:var(--texte-faible,#6a6862)}
.af-actions{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
.af-actions button,.af-dialogue button{font:inherit;font-size:12px;padding:3px 9px;border:1px solid var(--bordure,#c8c6c0);
  border-radius:var(--rayon-petit,3px);background:var(--surface,#fff);color:var(--texte,#1a1a1a);cursor:pointer}
.af-actions button:hover,.af-onglet:hover{background:var(--accent-doux,#eaf1f9)}
.af-actions .af-danger{color:var(--refus,#a52121)}
.af-statut{font-size:11px;padding:0 6px;border-radius:var(--rayon-petit,3px);background:var(--ok-fond,#eaf4ee);color:var(--ok,#1f6f3f)}
.af-statut.af-etude{background:var(--surface-appui,#f2f1ec);color:var(--texte-doux,#4a4842)}
.af-propres{margin-top:6px;color:var(--texte-doux,#4a4842)}
.af-propres button{font:inherit;font-size:12px;border:0;background:none;color:var(--accent,#1e5aa8);cursor:pointer;padding:0 2px}
.af-hors{display:flex;flex-wrap:wrap;gap:8px;align-items:center;color:var(--texte-doux,#4a4842)}
.af-dialogue{border:1px solid var(--bordure,#c8c6c0);border-radius:var(--rayon,4px);padding:14px 16px;
  max-width:min(560px,calc(100vw - 32px));font-family:var(--sans,system-ui,sans-serif);font-size:13px}
.af-liens{margin-top:6px;color:var(--texte-doux,#4a4842);display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}
.af-liens button{font:inherit;font-size:12px;padding:2px 8px;border:1px solid var(--bordure,#c8c6c0);border-radius:var(--rayon-petit,3px);background:var(--surface,#fff);color:var(--accent,#1e5aa8);cursor:pointer}
.af-lien{display:inline-flex;flex-wrap:wrap;gap:4px;align-items:center}
.af-source{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin:0 0 6px}
.af-dialogue label.af-coche{flex-direction:row;align-items:baseline;gap:6px;margin:0;flex:1;min-width:0;overflow-wrap:anywhere}
.af-dialogue label.af-facteur{flex-direction:row;align-items:center;gap:4px;margin:0}
.af-facteur input{width:5em}
.af-valeurs{color:var(--texte-faible,#6a6862);font-size:12px}
.af-dialogue::backdrop{background:rgba(26,26,26,.25)}
.af-dialogue label{display:flex;flex-direction:column;gap:4px;margin:0 0 10px}
.af-dialogue [hidden]{display:none}
.af-dialogue input,.af-dialogue select{font:inherit;padding:5px 7px;border:1px solid var(--bordure,#c8c6c0);border-radius:var(--rayon-petit,3px)}
.af-dialogue .af-boutons{display:flex;justify-content:flex-end;gap:6px}
.af-dialogue .af-principal{background:var(--accent,#1e5aa8);border-color:var(--accent,#1e5aa8);color:#fff}
.af-propre{box-shadow:inset 3px 0 0 var(--accent,#1e5aa8);background:var(--accent-doux,#eaf1f9)}
`;

function injecterStyle(doc: Document): void {
  if (doc.getElementById('af-style')) return;
  const s = doc.createElement('style');
  s.id = 'af-style';
  s.textContent = STYLE;
  doc.head.appendChild(s);
}

/** Boite modale ; « Annuler » n'est pas un bouton d'envoi (Entree valide toujours). */
function boite(doc: Document, html: string): HTMLDialogElement {
  const d = doc.createElement('dialog');
  d.className = 'af-dialogue';
  d.innerHTML = html;
  doc.body.appendChild(d);
  d.addEventListener('close', () => d.remove());
  for (const b of d.querySelectorAll('[data-fermer]')) b.addEventListener('click', () => d.close('non'));
  d.showModal();
  return d;
}

const ANNULER = (): string => `<button type="button" data-fermer>${T('Annuler', 'Cancel')}</button>`;

function demander(doc: Document, titre: string, valeur: string): Promise<string | null> {
  return new Promise((ok) => {
    const d = boite(
      doc,
      `<form method="dialog"><label>${ech(titre)}<input name="v" value="${ech(valeur)}" required></label>
       <div class="af-boutons">${ANNULER()}<button value="oui" class="af-principal">${T('Valider', 'OK')}</button></div></form>`
    );
    const champ = d.querySelector('input') as HTMLInputElement;
    champ.select();
    d.addEventListener('close', () => ok(d.returnValue === 'oui' && champ.value.trim() ? champ.value.trim() : null));
  });
}

function signaler(doc: Document, message: string): void {
  boite(doc, `<form method="dialog"><p>${ech(message)}</p><div class="af-boutons"><button class="af-principal">OK</button></div></form>`);
}

function messageDErreur(e: unknown): string {
  if (!(e instanceof ErreurProjet)) return String((e as Error)?.message ?? e);
  if (langueCourante() !== 'en') return e.message;
  const en: Record<string, string> = {
    format: 'Unknown or inconsistent project file.',
    introuvable: 'Item not found (deleted in another tab?).',
    cycle: 'Circular inheritance between sheets.',
    heritiers: 'Other sheets inherit from this one: detach them first.',
    'derniere-feuille': 'A calculation keeps at least one sheet.',
    deplacement: 'A folder cannot go into itself or one of its subfolders.',
  };
  return en[e.code] ?? e.message;
}

/** Libelle par defaut : le chemin, cles separees par « › ». */
const pastille = (v: EtatVerdict | 'perime' | null): string => {
  if (v === null) return '';
  const fr = { ok: 'Vérifié', alerte: 'À examiner', ko: 'Non vérifié', perime: 'À recalculer : données modifiées' }[v];
  const en = { ok: 'Verified', alerte: 'To review', ko: 'Not verified', perime: 'To recompute: data changed' }[v];
  const langue = document.documentElement.lang.startsWith('en') ? en : fr;
  return `<span class="af-pastille af-v-${v}" title="${langue}" aria-label="${langue}">${{ ok: '✓', alerte: '!', ko: '✗', perime: '↻' }[v]}</span>`;
};

const libelleBrut = (c: string): string => clesDuChemin(c).join(' › ');

/**
 * Libelle d'un champ lu sur la page : le texte du <label> du champ
 * [data-champ] ou [data-fixe] de la derniere cle du chemin, ou son aria-label ; une liste [data-liste] prend le titre de son cadre. Chaine vide si le
 * champ n'est pas a l'ecran. Suit donc la langue de la page sans table a tenir.
 */
const VERDICTS_KO = ['depasse', 'non-ok', 'refus', 'verdict-non-conforme', 'verdict-refus', 'verdict-impossible', 'verdict-instable'];
const VERDICTS_OK = ['ok', 'verdict-conforme', 'verdict-ok', 'verdict-sans-armatures'];

/**
 * Verdict affiche par l'app, lu sur la page : le pire de ses cartes `.verdict`.
 * Rend `null` s'il n'y a rien a conclure, notamment quand une erreur ou un avis
 * « resultat perime » est visible : l'ecran garde alors l'ancien resultat, qui
 * ne doit pas passer pour le verdict de la saisie courante. Une classe de
 * verdict inconnue compte comme une alerte, jamais comme un succes.
 */
export function verdictDepuisPage(doc: Pick<Document, 'querySelectorAll'>): EtatVerdict | null {
  const visibles = (sel: string): Element[] => Array.from(doc.querySelectorAll(sel)).filter((e) => !e.closest('[hidden]'));
  const alarme = visibles('.erreur,[data-role^="erreur"],[data-role="perime"]');
  if (alarme.some((e) => (e.textContent ?? '').trim() !== '')) return null;
  let pire: EtatVerdict | null = null;
  for (const e of visibles('.verdict')) {
    const classes = Array.from(e.classList).filter((c) => c !== 'verdict' && c !== 'bloc');
    if (classes.includes('constat')) continue;
    if (classes.some((c) => VERDICTS_KO.includes(c))) return 'ko';
    const favorable = classes.length === 0 || classes.some((c) => VERDICTS_OK.includes(c));
    if (!favorable) pire = 'alerte';
    else pire ??= 'ok';
  }
  return pire;
}

export function libelleDepuisPage(chemin: string, doc: Pick<Document, 'querySelector'>): string {
  const cle = clesDuChemin(chemin).at(-1) ?? '';
  const q = cle.replace(/["\\]/g, '\\$&');
  const champ = doc.querySelector(`[data-champ="${q}"],[data-fixe="${q}"]`);
  // Une liste (segments, charges...) se nomme par le titre de son cadre.
  const liste = champ ? null : doc.querySelector(`[data-liste="${q}"]`);
  const texte = champ
    ? (champ.closest('label')?.querySelector('span')?.textContent ?? champ.getAttribute('aria-label') ?? '')
    : (liste?.closest('fieldset')?.querySelector('legend')?.textContent ?? '');
  return texte.replace(/\s+/g, ' ').trim();
}

export function brancherFeuilles(o: OptionsFeuilles): BarreFeuilles {
  const doc = o.conteneur.ownerDocument;
  const fen = doc.defaultView as Window;
  const depot = o.depot ?? depotParDefaut();
  const delai = o.delai ?? 400;
  const hub =
    o.adresseHub ??
    new URL(`../WebAedificium/${langueCourante() === 'en' ? 'en/' : ''}`, fen.location.href.split(/[?#]/)[0].replace(/\/en\/[^/]*$/, '/')).href;
  injecterStyle(doc);

  const params = new URLSearchParams(fen.location.search);
  let projetId = params.get('projet');
  let calculId = params.get('calcul');
  let feuilleId = params.get('feuille');
  let projet: Projet | null = null;
  let minuterie: ReturnType<typeof setTimeout> | null = null;
  // Tant que la feuille n'est pas chargee, la saisie affichee n'est pas la
  // sienne : rien ne doit l'enregistrer dedans.
  let pret = false;
  // Derniere saisie enregistree : rien n'est reecrit tant qu'elle ne change pas
  // (une app qui redessine souvent, comme MBT, signale a chaque trace).
  let dernierEcrit = '';

  const calcul = (): Calcul | null => (projet && calculId ? (trouverCalcul(projet, calculId)?.calcul ?? null) : null);

  function majAdresse(): void {
    const u = new URL(fen.location.href);
    if (projetId && calculId && feuilleId) {
      u.searchParams.set('projet', projetId);
      u.searchParams.set('calcul', calculId);
      u.searchParams.set('feuille', feuilleId);
    } else {
      for (const k of ['projet', 'calcul', 'feuille']) u.searchParams.delete(k);
    }
    fen.history.replaceState(null, '', u.href);
  }

  /** Relit le projet, applique `fn`, enregistre, redessine. */
  async function modifier(fn: (p: Projet, c: Calcul) => void): Promise<boolean> {
    try {
      if (!projetId || !calculId) return false;
      const frais = await depot.lire(projetId);
      if (!frais) throw new ErreurProjet('introuvable', T('Projet introuvable dans ce navigateur.', 'Project not found in this browser.'));
      projet = frais;
      const c = calcul();
      if (!c) throw new ErreurProjet('introuvable', T('Calcul introuvable dans le projet.', 'Calculation not found in the project.'));
      fn(projet, c);
      toucher(projet);
      await depot.ecrire(projet);
      dessiner();
      return true;
    } catch (e) {
      signaler(doc, messageDErreur(e));
      return false;
    }
  }

  async function enregistrer(): Promise<void> {
    if (minuterie !== null) {
      clearTimeout(minuterie);
      minuterie = null;
    }
    if (!feuilleId || !pret) return;
    const fid = feuilleId;
    const donnees = o.lire();
    const verdict = o.verdict ? o.verdict() : verdictDepuisPage(doc);
    const sorties = o.sorties ? o.sorties() : null;
    const texte = `${fid}:${JSON.stringify(donnees)}:${verdict}:${JSON.stringify(sorties)}`;
    if (texte === dernierEcrit) return;
    const ok = await modifier((_p, c) => {
      ecrireFeuille(c, fid, donnees);
      definirVerdict(c, fid, verdict);
      if (sorties) publierSorties(c, fid, sorties);
    });
    if (ok) dernierEcrit = texte;
  }

  function chargerFeuille(): void {
    const c = calcul();
    if (!c || !feuilleId) return;
    const d = donneesDeFeuille(c, feuilleId);
    dernierEcrit = `${feuilleId}:${JSON.stringify(d)}:${verdictDeFeuille(c, feuilleId)}:${JSON.stringify(trouverFeuille(c, feuilleId).sorties ?? null)}`;
    o.charger(d);
    if (projet && calculId) {
      const k = cartoucheDuProjet(projet, calculId, feuilleId);
      if (k !== null) (o.cartouche ?? ((x: CartoucheProjet) => remplirCartouche(doc, x)))(k);
    }
  }

  const refCourante = (): { calcul: string; feuille: string } | null => (calculId && feuilleId ? { calcul: calculId, feuille: feuilleId } : null);

  /**
   * Relit les sources des liens de la feuille ouverte et les passe a l'app, qui recalcule :
   * c'est ce qui met a jour un poteau quand la poutre qui le charge a change.
   */
  async function recevoirLiens(): Promise<void> {
    const c = calcul();
    const ref = refCourante();
    if (!c || !ref || !o.appliquerLien) return;
    const liens = trouverFeuille(c, ref.feuille).liens ?? [];
    if (liens.length === 0) return;
    const recus: { cle: string; valeur: ParAction; provenance: string[] }[] = [];
    await modifier((p) => {
      for (const l of liens) {
        const { valeur } = actualiserLien(p, ref, l.cible);
        recus.push({ cle: l.cible, valeur, provenance: provenanceDuLien(p, lienDe(p, ref, l.cible)!) });
      }
    });
    for (const r of recus) o.appliquerLien(r.cle, r.valeur, r.provenance);
    if (recus.length) await enregistrer();
  }

  /** Boite de choix des sorties a lier au groupe `g`, avec un facteur par source. */
  function choisirSources(g: GroupeCharges): void {
    const ref = refCourante();
    if (!projet || !ref) return;
    const choix = sortiesProposees(projet, ref, g.unite);
    const actuel = lienDe(projet, ref, g.cle);
    const deja = (x: { calcul: string; feuille: string; sortie: { cle: string } }) =>
      actuel?.sources.find((s) => s.calcul === x.calcul && s.feuille === x.feuille && s.sortie === x.sortie.cle);
    const lignes = choix.length
      ? choix
          .map((x, i) => {
            const s = deja(x);
            const valeurs = Object.entries(x.sortie.parAction).map(([k, v]) => `${k} ${v.toLocaleString(langueCourante() === 'en' ? 'en-GB' : 'fr-FR')}`).join(' · ');
            return `<div class="af-source"><label class="af-coche"><input type="checkbox" name="s${i}"${s ? ' checked' : ''}>
              ${ech(x.provenance)} › ${ech(x.sortie.libelle)} <span class="af-valeurs">${ech(valeurs)} ${ech(x.sortie.unite)}</span></label>
              <label class="af-facteur">× <input name="f${i}" type="number" step="any" value="${s ? s.facteur : 1}"></label></div>`;
          })
          .join('')
      : `<p>${T(`Aucune sortie en ${g.unite} dans le projet. Ouvrez d’abord la feuille qui la produit (une poutre, un mur…).`, `No output in ${g.unite} in the project. First open the sheet that produces it (a beam, a wall…).`)}</p>`;
    const d = boite(
      doc,
      `<form method="dialog"><p><strong>${ech(g.libelle)}</strong> (${ech(g.unite)}) ${T('reçu de', 'received from')} :</p>${lignes}
       <div class="af-boutons">${ANNULER()}${choix.length ? `<button value="oui" class="af-principal">${T('Lier', 'Link')}</button>` : ''}</div></form>`
    );
    d.addEventListener('close', async () => {
      if (d.returnValue !== 'oui') return;
      const f = d.querySelector('form') as HTMLFormElement;
      const retenues = choix
        .map((x, i) => ({ x, coche: (f.elements.namedItem(`s${i}`) as HTMLInputElement).checked, facteur: Number((f.elements.namedItem(`f${i}`) as HTMLInputElement).value) }))
        .filter((r) => r.coche)
        .map((r) => ({ calcul: r.x.calcul, feuille: r.x.feuille, sortie: r.x.sortie.cle, facteur: r.facteur }));
      let valeur: ParAction = {};
      let provenance: string[] = [];
      const ok = await modifier((p) => {
        if (retenues.length === 0) {
          delier(p, ref, g.cle);
          return;
        }
        valeur = lier(p, ref, g.cle, g.unite, retenues);
        provenance = provenanceDuLien(p, lienDe(p, ref, g.cle)!);
      });
      if (ok && retenues.length) {
        o.appliquerLien?.(g.cle, valeur, provenance);
        await enregistrer();
      }
    });
  }

  /** Ligne des charges recues : un bouton par groupe, avec la provenance des groupes lies. */
  function ligneDesLiens(): string {
    const ref = refCourante();
    if (!projet || !ref || !o.groupes?.length) return '';
    const items = o.groupes.map((g) => {
      const l = lienDe(projet as Projet, ref, g.cle);
      if (!l) return `<button data-af-lier="${ech(g.cle)}" title="${T('Recevoir ces charges d’une autre feuille du projet', 'Receive these loads from another sheet of the project')}">⇠ ${ech(g.libelle)}…</button>`;
      const etat = etatLien(projet as Projet, l);
      const marque = etat === 'a-jour' ? '' : etat === 'perime' ? ` <span class="af-v-perime">${T('à actualiser', 'to update')}</span>` : ` <span class="af-v-alerte">${T('source supprimée', 'source deleted')}</span>`;
      return `<span class="af-lien">⇠ ${ech(g.libelle)} : ${provenanceDuLien(projet as Projet, l).map(ech).join(' + ')}${marque}
        <button data-af-lier="${ech(g.cle)}">${T('Modifier', 'Edit')}</button><button data-af-delier="${ech(g.cle)}">${T('Délier', 'Unlink')}</button></span>`;
    });
    return `<div class="af-liens">${T('Charges reçues', 'Received loads')} : ${items.join(' ')}</div>`;
  }

  /** Les autres calculs du projet, toutes apps confondues, pour y aller d'un clic. */
  function menuAutresCalculs(p: Projet, actuel: Calcul): string {
    const options = elements(p).flatMap((e) =>
      e.calculs
        .filter((k) => k.id !== actuel.id && k.adresse)
        .map((k) => {
          const u = new URL(k.adresse, fen.location.href);
          u.search = new URLSearchParams({ projet: p.id, calcul: k.id, feuille: k.active }).toString();
          const libelle = [...cheminDuNoeud(p, e.id), k.nom || k.app].join(' › ');
          return `<option value="${ech(u.href)}">${ech(libelle)}</option>`;
        })
    );
    if (options.length === 0) return '';
    return `<label class="af-aller">${T('Aller à', 'Go to')}
      <select data-af-aller><option value="">${T('autre calcul du projet…', 'other calculation in the project…')}</option>${options.join('')}</select></label>`;
  }

  async function changerDeFeuille(id: string): Promise<void> {
    await enregistrer();
    feuilleId = id;
    await modifier((_p, c) => (c.active = id));
    majAdresse();
    chargerFeuille();
    dessiner();
    await recevoirLiens();
  }

  /* -------------------------------------------------------------- */
  /* Dessin                                                         */
  /* -------------------------------------------------------------- */

  function dessinerHorsProjet(): void {
    o.conteneur.innerHTML = `<div class="af-barre af-hors">
        <span>${T('Calcul hors projet.', 'Calculation outside any project.')}</span>
        <span class="af-actions" style="margin:0"><button data-af="ranger">${T('Ranger dans un projet…', 'File in a project…')}</button></span>
        <a href="${ech(hub)}#projets" target="_blank" rel="noopener">${T('Mes projets', 'My projects')} ↗</a></div>`;
    o.marquer?.([]);
  }

  function dessiner(): void {
    const c = calcul();
    if (!projet || !c || !feuilleId) {
      dessinerHorsProjet();
      return;
    }
    if (!c.feuilles.some((f) => f.id === feuilleId)) feuilleId = c.active;
    const f = trouverFeuille(c, feuilleId as string);
    const chemin = [projet.nom, ...cheminDuNoeud(projet, c.id).slice(0, -1), c.nom || o.nomApp].map(ech).join(' › ');
    const onglets = c.feuilles
      .map((x) => {
        const origine = x.origine ? c.feuilles.find((y) => y.id === x.origine)?.nom : null;
        return `<button class="af-onglet${x.statut === 'etude' ? ' af-etude' : ''}" role="tab" aria-selected="${x.id === f.id}" data-af-feuille="${ech(x.id)}"
          title="${x.statut === 'justifier' ? T('À justifier : part dans la note', 'To justify: goes into the report') : T('Étude : hors note', 'Study: not in the report')}">
          ${pastille(projet && aRecalculer(projet, { calcul: c.id, feuille: x.id }) ? 'perime' : verdictDeFeuille(c, x.id))}${ech(x.nom)}${origine ? `<span class="af-origine">← ${ech(origine)}</span>` : ''}</button>`;
      })
      .join('');
    const propres = champsSurcharges(c, f.id);
    const nom = (k: string): string => (o.libelle ? o.libelle(k) : '') || libelleDepuisPage(k, doc) || libelleBrut(k);
    const ligneOrigine = f.origine
      ? `<div class="af-propres">${T("D'après", 'Based on')} « ${ech(c.feuilles.find((y) => y.id === f.origine)?.nom ?? '?')} » ·
          ${
            propres.length === 0
              ? T('aucun champ propre : tout suit la feuille d’origine.', 'no own field: everything follows the original sheet.')
              : `${T('propre à cette feuille', 'own to this sheet')} : ${propres
                  .map((k) => `${ech(nom(k))} <button data-af-revenir="${ech(k)}" title="${T('Revenir à la valeur de la feuille d’origine', 'Back to the value of the original sheet')}">↺</button>`)
                  .join(' · ')}`
          }</div>`
      : '';
    o.conteneur.innerHTML = `<div class="af-barre">
        <div class="af-chemin"><a href="${ech(hub)}#projets/${ech(projet.id)}" target="_blank" rel="noopener">${chemin}</a>${menuAutresCalculs(projet, c)}</div>
        <div class="af-onglets" role="tablist">${onglets}
          <span class="af-statut${f.statut === 'etude' ? ' af-etude' : ''}">${f.statut === 'justifier' ? T('à justifier', 'to justify') : T('étude', 'study')}</span></div>
        <div class="af-actions">
          <button data-af="dupliquer" title="${T('Nouvelle feuille qui suit celle-ci, sauf les champs que vous changerez', 'New sheet that follows this one, except the fields you change')}">${T('Dupliquer', 'Duplicate')}</button>
          <button data-af="copier">${T('Copie indépendante', 'Independent copy')}</button>
          <button data-af="renommer">${T('Renommer', 'Rename')}</button>
          <button data-af="statut">${f.statut === 'justifier' ? T('Passer en étude', 'Mark as study') : T('Passer à justifier', 'Mark to justify')}</button>
          ${f.origine ? `<button data-af="detacher" title="${T('La feuille ne suit plus son origine', 'The sheet stops following its origin')}">${T('Détacher', 'Detach')}</button>` : ''}
          <button data-af="supprimer" class="af-danger">${T('Supprimer la feuille', 'Delete sheet')}</button>
          <button data-af="sortir">${T('Quitter le projet', 'Leave the project')}</button>
        </div>${ligneOrigine}${ligneDesLiens()}</div>`;
    o.marquer?.(propres);
  }

  /* -------------------------------------------------------------- */
  /* Actions                                                        */
  /* -------------------------------------------------------------- */

  async function ranger(): Promise<void> {
    const liste = await depot.lister();
    const choixProjets = liste.map((r) => `<option value="${ech(r.id)}">${ech(r.nom)}</option>`).join('');
    const d = boite(
      doc,
      `<form method="dialog">
        <label>${T('Projet', 'Project')}<select name="projet">${choixProjets}<option value="">${T('Nouveau projet…', 'New project…')}</option></select></label>
        <label data-nouveau>${T('Nom du nouveau projet', 'New project name')}<input name="nomProjet"></label>
        <label>${T('Élément (repère)', 'Element (mark)')}<select name="element"></select></label>
        <label data-nouvel-element>${T('Repère du nouvel élément (P1, M1…)', 'New element mark (B1, W1…)')}<input name="nomElement"></label>
        <div class="af-boutons">${ANNULER()}<button value="oui" class="af-principal">${T('Ranger', 'File')}</button></div></form>`
    );
    const f = d.querySelector('form') as HTMLFormElement;
    const selP = f.elements.namedItem('projet') as HTMLSelectElement;
    const selE = f.elements.namedItem('element') as HTMLSelectElement;
    const nouveau = d.querySelector('[data-nouveau]') as HTMLElement;
    const nouvelElement = d.querySelector('[data-nouvel-element]') as HTMLElement;
    let lu: Projet | null = null;
    async function majElements(): Promise<void> {
      lu = selP.value ? await depot.lire(selP.value) : null;
      nouveau.hidden = selP.value !== '';
      const els = lu ? elements(lu) : [];
      selE.innerHTML =
        els.map((e) => `<option value="${ech(e.id)}">${ech(cheminDuNoeud(lu as Projet, e.id).join(' › '))}</option>`).join('') +
        `<option value="">${T('Nouvel élément…', 'New element…')}</option>`;
      nouvelElement.hidden = selE.value !== '';
    }
    selP.addEventListener('change', () => void majElements());
    selE.addEventListener('change', () => (nouvelElement.hidden = selE.value !== ''));
    await majElements();
    d.addEventListener('close', async () => {
      if (d.returnValue !== 'oui') return;
      try {
        const nomP = (f.elements.namedItem('nomProjet') as HTMLInputElement).value.trim();
        const nomE = (f.elements.namedItem('nomElement') as HTMLInputElement).value.trim();
        const p = selP.value ? await depot.lire(selP.value) : creerProjet(nomP || T('Projet sans nom', 'Untitled project'));
        if (!p) return;
        const elementId = selE.value && selP.value ? selE.value : ajouterElement(p, null, nomE || o.nomApp).id;
        // Nom de calcul vide : on affiche le nom de l'app, dans la langue de la page.
        const c = ajouterCalcul(p, elementId, { app: o.app, adresse: fen.location.href.split(/[?#]/)[0], nom: '' }, o.lire(), T('Feuille 1', 'Sheet 1'));
        await depot.ecrire(p);
        projet = p;
        projetId = p.id;
        calculId = c.id;
        feuilleId = c.active;
        majAdresse();
        dessiner();
      } catch (e) {
        signaler(doc, messageDErreur(e));
      }
    });
  }

  async function agir(action: string): Promise<void> {
    const fid = feuilleId as string;
    switch (action) {
      case 'ranger':
        await ranger();
        return;
      case 'dupliquer':
      case 'copier': {
        await enregistrer();
        let nouvelle = '';
        if (await modifier((_p, c) => (nouvelle = dupliquerFeuille(c, fid, action === 'dupliquer', T('Feuille', 'Sheet')).id))) {
          feuilleId = nouvelle;
          majAdresse();
          chargerFeuille();
          dessiner();
        }
        return;
      }
      case 'renommer': {
        const c = calcul();
        const nom = await demander(doc, T('Nom de la feuille', 'Sheet name'), c ? trouverFeuille(c, fid).nom : '');
        if (nom) await modifier((p) => renommer(p, fid, nom));
        return;
      }
      case 'statut':
        await modifier((_p, c) => definirStatut(c, fid, trouverFeuille(c, fid).statut === 'justifier' ? 'etude' : 'justifier'));
        return;
      case 'detacher':
        await enregistrer();
        await modifier((_p, c) => detacherFeuille(c, fid));
        return;
      case 'supprimer': {
        const c = calcul();
        if (!c) return;
        const nom = trouverFeuille(c, fid).nom;
        const d = boite(
          doc,
          `<form method="dialog"><p>${ech(T(`Supprimer la feuille « ${nom} » ?`, `Delete the sheet “${nom}”?`))}</p>
           <div class="af-boutons">${ANNULER()}<button value="oui" class="af-principal">${T('Supprimer', 'Delete')}</button></div></form>`
        );
        d.addEventListener('close', async () => {
          if (d.returnValue !== 'oui') return;
          if (minuterie !== null) clearTimeout(minuterie);
          minuterie = null;
          if (await modifier((_p, k) => supprimerFeuille(k, fid))) {
            feuilleId = calcul()?.active ?? null;
            majAdresse();
            chargerFeuille();
            dessiner();
          }
        });
        return;
      }
      case 'sortir':
        await enregistrer();
        projet = null;
        projetId = calculId = feuilleId = null;
        majAdresse();
        dessiner();
        return;
    }
  }

  // « Aller à » : on enregistre la saisie en cours, puis on ouvre l'autre calcul.
  o.conteneur.addEventListener('change', (ev) => {
    const sel = ev.target as HTMLSelectElement;
    if (!sel.matches('[data-af-aller]') || !sel.value) return;
    const cible = sel.value;
    void enregistrer().then(() => fen.location.assign(cible));
  });

  o.conteneur.addEventListener('click', (ev) => {
    const cible = ev.target as HTMLElement;
    const onglet = cible.closest<HTMLElement>('[data-af-feuille]');
    if (onglet) {
      const id = onglet.dataset.afFeuille as string;
      if (id !== feuilleId) void changerDeFeuille(id);
      return;
    }
    const rev = cible.closest<HTMLElement>('[data-af-revenir]');
    if (rev) {
      const k = rev.dataset.afRevenir as string;
      const fid = feuilleId as string;
      void (async () => {
        await enregistrer();
        if (await modifier((_p, c) => revenirAOrigine(c, fid, [k]))) chargerFeuille();
      })();
      return;
    }
    const lierB = cible.closest<HTMLElement>('[data-af-lier]');
    if (lierB) {
      const g = o.groupes?.find((x) => x.cle === lierB.dataset.afLier);
      if (g) void enregistrer().then(() => choisirSources(g));
      return;
    }
    const delierB = cible.closest<HTMLElement>('[data-af-delier]');
    if (delierB) {
      const ref = refCourante();
      const k = delierB.dataset.afDelier as string;
      if (ref) void modifier((p) => void delier(p, ref, k));
      return;
    }
    const b = cible.closest<HTMLElement>('[data-af]');
    if (b) void agir(b.dataset.af as string);
  });

  // Retour sur l'onglet : le projet a pu changer ailleurs (feuille d'origine
  // modifiee dans un autre onglet, renommage dans le hub).
  fen.addEventListener('focus', () => {
    if (!projetId || minuterie !== null) return;
    void depot.lire(projetId).then((p) => {
      if (!p) return;
      projet = p;
      chargerFeuille();
      dessiner();
      void recevoirLiens();
    });
  });
  fen.addEventListener('pagehide', () => void enregistrer());

  // Ouverture : depuis le hub (parametres) ou hors projet.
  void (async () => {
    if (projetId && calculId) {
      try {
        projet = await depot.lire(projetId);
      } catch {
        projet = null;
      }
      const c = calcul();
      if (!c) {
        signaler(doc, T('Ce calcul n’existe plus dans ce navigateur : l’app s’ouvre hors projet.', 'This calculation no longer exists in this browser: the app opens outside any project.'));
        projetId = calculId = feuilleId = null;
        projet = null;
        majAdresse();
      } else {
        if (!feuilleId || !c.feuilles.some((f) => f.id === feuilleId)) feuilleId = c.active;
        const d = donneesDeFeuille(c, feuilleId);
        pret = true;
        if (d === null) {
          // Calcul cree depuis le hub : l'app prend ses valeurs par defaut et les ecrit.
          o.charger(null);
          await enregistrer();
        } else {
          o.charger(d);
        }
        majAdresse();
      }
    }
    pret = true;
    dessiner();
    await recevoirLiens();
  })();

  return {
    signaler() {
      if (!feuilleId || !pret) return;
      if (minuterie !== null) clearTimeout(minuterie);
      minuterie = setTimeout(() => void enregistrer(), delai);
    },
    dansUnProjet: () => feuilleId !== null,
    enregistrer,
    cartouche: () => (projet && calculId && feuilleId ? cartoucheDuProjet(projet, calculId, feuilleId) : null),
    lien(cle) {
      const ref = refCourante();
      const l = projet && ref ? lienDe(projet, ref, cle) : null;
      if (!projet || !l) return null;
      return { valeur: { ...l.valeur } as ParAction, provenance: provenanceDuLien(projet, l), etat: etatLien(projet, l) };
    },
  };
}
