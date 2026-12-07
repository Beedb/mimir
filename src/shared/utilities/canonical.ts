/** JSON canônico (chaves ordenadas) para comparação e hash estáveis. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value)) ?? 'undefined';
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object' && !(value instanceof Blob)) {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value).sort()) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = sortKeys(v);
    }
    return out;
  }
  return value;
}

/** SHA-256 em hexadecimal (Web Crypto). */
export async function sha256Hex(data: string | ArrayBuffer | Blob): Promise<string> {
  let buf: ArrayBuffer;
  if (typeof data === 'string') buf = new TextEncoder().encode(data).buffer as ArrayBuffer;
  else if (data instanceof Blob) buf = await data.arrayBuffer();
  else buf = data;
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
