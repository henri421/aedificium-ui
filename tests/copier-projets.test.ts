// Copies sans types pour les outils sans compilation (audit R12).
import { describe, expect, it } from 'vitest';
// @ts-expect-error module JavaScript sans declaration de types
import { dependances, genere } from '../scripts/copier-projets.mjs';

describe('scripts/copier-projets.mjs', () => {
  it('rend un module JavaScript avec son en-tete, sans annotation de type', () => {
    const js: string = genere('projets-stockage');
    expect(js.startsWith('// GENERE depuis aedificium-ui/src/projets-stockage.ts par aedificium-ui/scripts/copier-projets.mjs.')).toBe(true);
    expect(js).toContain("from './projets.js'");
    expect(js).not.toMatch(/\binterface\s+\w+\s*\{/);
  });

  it('tout import relatif finit en .js, et les dependances de feuilles-dom sont listees', () => {
    const deps: string[] = dependances('feuilles-dom');
    for (const n of deps) expect(genere(n)).not.toMatch(/from '\.\/[\w-]+'/);
    expect([...deps].sort()).toEqual(['cartouche-projet', 'feuilles-dom', 'format', 'langue', 'liens', 'moteur', 'projets', 'projets-stockage']);
  });
});
