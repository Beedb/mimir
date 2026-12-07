/**
 * Leitura e criação de ZIP com proteções contra arquivos malformados ou
 * maliciosos: limite de entradas, de tamanho descompactado e de taxa de
 * compressão (zip bomb), caminhos inseguros ("..", absolutos) e entradas de
 * sistema (__MACOSX, .DS_Store) ignorados.
 */
import { unzip, unzipSync, zip, type Unzipped, type Zippable } from 'fflate';

export const ZIP_LIMITS = {
  maxEntries: 5000,
  maxEntryBytes: 256 * 1024 * 1024,
  maxTotalBytes: 768 * 1024 * 1024,
  /** Taxa máxima descompactado/compactado para entradas acima de 1 MB. */
  maxRatio: 200,
};

export class ZipError extends Error {}

export interface ZipEntryInfo {
  name: string;
  compressedSize: number;
  size: number;
}

async function bytesOf(blob: Blob | Uint8Array): Promise<Uint8Array> {
  return blob instanceof Uint8Array ? blob : new Uint8Array(await blob.arrayBuffer());
}

/** Normaliza o caminho de uma entrada; retorna null se for inseguro ou irrelevante. */
export function safeEntryPath(name: string): string | null {
  const p = name.replace(/\\/g, '/');
  if (p.endsWith('/')) return null; // diretório
  if (p.startsWith('/') || /^[a-z]:/i.test(p)) return null;
  const parts = p.split('/').filter((x) => x && x !== '.');
  if (parts.some((x) => x === '..')) return null;
  if (parts.some((x) => x === '__MACOSX' || x === '.DS_Store' || x === 'Thumbs.db' || x === 'desktop.ini')) return null;
  return parts.join('/');
}

/** Lista as entradas sem descompactar. */
export async function listZipEntries(blob: Blob | Uint8Array): Promise<ZipEntryInfo[]> {
  const data = await bytesOf(blob);
  const out: ZipEntryInfo[] = [];
  try {
    unzipSync(data, {
      filter(f) {
        if (out.length >= ZIP_LIMITS.maxEntries + 1) return false;
        out.push({ name: f.name, compressedSize: f.size, size: f.originalSize });
        return false;
      },
    });
  } catch (e) {
    throw new ZipError(`ZIP malformado: ${(e as Error).message}`);
  }
  return out;
}

/** Lê uma única entrada (sem limites de tamanho estritos além do total). */
export async function readZipEntry(blob: Blob | Uint8Array, name: string): Promise<Uint8Array> {
  const data = await bytesOf(blob);
  let result: Unzipped;
  try {
    result = unzipSync(data, {
      filter: (f) => {
        if (f.name !== name) return false;
        if (f.originalSize > ZIP_LIMITS.maxEntryBytes) throw new ZipError(`Entrada "${name}" grande demais.`);
        return true;
      },
    });
  } catch (e) {
    if (e instanceof ZipError) throw e;
    throw new ZipError(`ZIP malformado: ${(e as Error).message}`);
  }
  const bytes = result[name];
  if (!bytes) throw new ZipError(`Entrada "${name}" não encontrada.`);
  return bytes;
}

function checkEntry(f: { name: string; size: number; originalSize: number }, running: { total: number }) {
  if (f.originalSize > ZIP_LIMITS.maxEntryBytes) throw new ZipError(`"${f.name}" excede ${ZIP_LIMITS.maxEntryBytes / 1024 / 1024} MB descompactado.`);
  if (f.originalSize > 1024 * 1024 && f.size > 0 && f.originalSize / f.size > ZIP_LIMITS.maxRatio) {
    throw new ZipError(`"${f.name}" tem taxa de compressão suspeita (possível zip bomb).`);
  }
  running.total += f.originalSize;
  if (running.total > ZIP_LIMITS.maxTotalBytes) throw new ZipError('O conteúdo descompactado excede o limite total permitido.');
}

export interface ExtractedEntry {
  path: string;
  data: Uint8Array;
}

/**
 * Extrai todas as entradas seguras. `select` permite filtrar por caminho.
 * Os tamanhos declarados são verificados antes e os reais depois da extração.
 */
export async function extractZip(blob: Blob | Uint8Array, select?: (path: string) => boolean): Promise<ExtractedEntry[]> {
  const data = await bytesOf(blob);
  const running = { total: 0 };
  let count = 0;
  const pathMap = new Map<string, string>();
  const filter = (f: { name: string; size: number; originalSize: number }) => {
    const safe = safeEntryPath(f.name);
    if (!safe || (select && !select(safe))) return false;
    if (++count > ZIP_LIMITS.maxEntries) throw new ZipError(`ZIP com mais de ${ZIP_LIMITS.maxEntries} arquivos.`);
    checkEntry(f, running);
    pathMap.set(f.name, safe);
    return true;
  };
  let result: Unzipped;
  try {
    result = await new Promise<Unzipped>((resolve, reject) => {
      try {
        unzip(data, { filter }, (err, res) => (err ? reject(err) : resolve(res)));
      } catch (e) {
        reject(e);
      }
    });
  } catch (e) {
    if (e instanceof ZipError) throw e;
    // Ambientes sem Worker: tenta de forma síncrona.
    try {
      running.total = 0;
      count = 0;
      result = unzipSync(data, { filter });
    } catch (e2) {
      if (e2 instanceof ZipError) throw e2;
      throw new ZipError(`ZIP malformado: ${(e2 as Error).message}`);
    }
  }
  const out: ExtractedEntry[] = [];
  let realTotal = 0;
  for (const [name, bytes] of Object.entries(result)) {
    const path = pathMap.get(name);
    if (!path) continue;
    realTotal += bytes.length;
    if (bytes.length > ZIP_LIMITS.maxEntryBytes || realTotal > ZIP_LIMITS.maxTotalBytes) throw new ZipError('Conteúdo descompactado maior que o declarado — arquivo recusado.');
    out.push({ path, data: bytes });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

const STORED_EXT = /\.(pdf|png|jpe?g|webp|gif|zip|epub|docx|odt|woff2?)$/i;

/** Cria um ZIP. Arquivos já comprimidos são apenas armazenados. */
export async function createZip(files: { path: string; data: Uint8Array | string }[]): Promise<Blob> {
  const enc = new TextEncoder();
  const tree: Zippable = {};
  const used = new Set<string>();
  for (const f of files) {
    let path = safeEntryPath(f.path) ?? 'arquivo';
    if (used.has(path)) {
      const m = /^(.*?)(\.[^./]+)?$/.exec(path)!;
      let i = 2;
      while (used.has(`${m[1]} (${i})${m[2] ?? ''}`)) i++;
      path = `${m[1]} (${i})${m[2] ?? ''}`;
    }
    used.add(path);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    tree[path] = [data, { level: STORED_EXT.test(path) ? 0 : 6 }];
  }
  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    try {
      zip(tree, (err, res) => (err ? reject(err) : resolve(res)));
    } catch (e) {
      reject(e);
    }
  });
  return new Blob([bytes as BlobPart], { type: 'application/zip' });
}
