/**
 * Lê as linhas de estatística de uma ficha de adversário ou ambiente de
 * Daggerheart no formato combinado no "Modelo de formatação":
 *
 *   *Patamar 1 Padrão*
 *   **Motivações e táticas:** …
 *   **Dificuldade:** 12 | **Limiares:** 8/15 | **PV:** 5 | **Fadiga:** 3
 *   **Ataque:** +2 | **Garras:** Corpo a corpo | 1d8+2 fís
 *   **Experiência:** Rastrear +2
 *
 * Ambientes usam **Impulsos:**, **Dificuldade:** e **Adversários potenciais:**.
 * Só extrai o que está escrito; nada é calculado ou inventado.
 */

const noAccents = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const key = (s) => noAccents(s).toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

const LABELS = {
  dificuldade: 'dificuldade',
  limiares: 'limiares',
  'limiares de dano': 'limiares',
  pv: 'pv',
  'pontos de vida': 'pv',
  fadiga: 'fadiga',
  'pontos de fadiga': 'fadiga',
  ataque: 'ataque',
  experiencia: 'experiencias',
  experiencias: 'experiencias',
  'motivacoes e taticas': 'motivacoes',
  impulsos: 'impulsos',
  'adversarios potenciais': 'adversariosPotenciais',
};
const NUMERIC = new Set(['dificuldade', 'pv', 'fadiga']);

/** @returns {{ kind: 'adversario' | 'ambiente', fields: Record<string, string | number> } | null} */
export function parseStatblock(md) {
  const lines = md.split('\n').map((l) => l.trim());
  const tierLine = lines.find((l) => /^[*_]Patamar\s+\d/i.test(l));
  if (!tierLine) return null;
  const fields = {};
  const tm = tierLine.replace(/^[*_]+|[*_]+$/g, '').match(/^Patamar\s+(\d+)\s*(.*)$/i);
  if (tm) {
    fields.patamar = tm[1];
    if (tm[2].trim()) fields.tipo = tm[2].trim();
  }
  for (const line of lines) {
    if (!line.startsWith('**')) continue;
    const parts = line.split(/\s+\|\s+/);
    for (let i = 0; i < parts.length; i++) {
      const m = parts[i].match(/^\*\*([^*:]+):\*\*\s*(.*)$/);
      if (!m) continue;
      const k = LABELS[key(m[1])];
      if (!k) continue;
      if (k === 'ataque') {
        fields.ataque = m[2].trim();
        // O restante da linha é o ataque padrão: "**Garras:** Corpo a corpo | 1d8+2 fís".
        const rest = parts.slice(i + 1).join(' | ').replace(/\*\*([^*]+):\*\*/, '$1:').trim();
        if (rest) fields.ataquePadrao = rest;
        break;
      }
      const v = m[2].trim();
      if (NUMERIC.has(k)) {
        const n = Number(v.match(/-?\d+/)?.[0]);
        if (Number.isFinite(n)) fields[k] = n;
      } else if (v) fields[k] = v;
    }
  }
  const kind = 'impulsos' in fields || 'adversariosPotenciais' in fields ? 'ambiente' : 'adversario';
  if (fields.tipo) {
    fields[kind === 'ambiente' ? 'tipoAmbiente' : 'tipoAdversario'] = fields.tipo;
    delete fields.tipo;
  }
  return { kind, fields };
}
