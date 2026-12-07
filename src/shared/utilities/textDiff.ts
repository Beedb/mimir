/**
 * Diferença entre textos por linhas (algoritmo de Myers, O(ND)).
 * Usada para comparar versões de documentos.
 */
export type DiffOp = { type: 'equal' | 'add' | 'remove'; lines: string[] };

export const MAX_DIFF_LINES = 20000;

export function diffLines(a: string[], b: string[], maxEdits = 4000): DiffOp[] | null {
  // Remove prefixo e sufixo comuns (acelera muito o caso típico).
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const A = a.slice(start, endA);
  const B = b.slice(start, endB);
  const n = A.length;
  const m = B.length;
  const max = Math.min(n + m, maxEdits);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  let found = n === 0 && m === 0;
  for (let d = 0; d <= max && !found; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!) ? v[offset + k + 1]! : v[offset + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && A[x] === B[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = true;
        trace.push(v.slice());
        break;
      }
    }
  }
  if (!found) return null;

  // Reconstrói o caminho.
  const ops: { type: DiffOp['type']; line: string }[] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 2; d >= 0 && (x > 0 || y > 0); d--) {
    const vv = trace[d]!;
    const k = x - y;
    const prevK = k === -d || (k !== d && vv[offset + k - 1]! < vv[offset + k + 1]!) ? k + 1 : k - 1;
    const prevX = d === 0 ? 0 : vv[offset + prevK]!;
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) ops.push({ type: 'equal', line: A[--x]! }), y--;
    if (d > 0) {
      if (x === prevX) ops.push({ type: 'add', line: B[--y]! });
      else ops.push({ type: 'remove', line: A[--x]! });
    }
  }
  while (x > 0 && y > 0) ops.push({ type: 'equal', line: A[--x]! }), y--;
  ops.reverse();

  const out: DiffOp[] = [];
  const push = (type: DiffOp['type'], lines: string[]) => {
    if (!lines.length) return;
    const last = out[out.length - 1];
    if (last && last.type === type) last.lines.push(...lines);
    else out.push({ type, lines: [...lines] });
  };
  push('equal', a.slice(0, start));
  for (const op of ops) push(op.type, [op.line]);
  push('equal', a.slice(endA));
  return out;
}

export function diffStats(ops: DiffOp[]) {
  let added = 0;
  let removed = 0;
  for (const o of ops) {
    if (o.type === 'add') added += o.lines.length;
    if (o.type === 'remove') removed += o.lines.length;
  }
  return { added, removed };
}
