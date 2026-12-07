import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { getDb } from '@/core/database/db';
import type { FolderRecord } from '@/core/database/types';
import { onIndexProgress } from '@/core/documents/repository';

export interface FolderNode extends FolderRecord {
  depth: number;
  children: FolderNode[];
}

export function buildFolderTree(folders: FolderRecord[]): { roots: FolderNode[]; flat: FolderNode[] } {
  const nodes = new Map<string, FolderNode>(folders.map((f) => [f.id, { ...f, depth: 0, children: [] }]));
  const roots: FolderNode[] = [];
  for (const n of nodes.values()) {
    const parent = n.parentId ? nodes.get(n.parentId) : undefined;
    if (parent) parent.children.push(n);
    else roots.push(n);
  }
  const sort = (list: FolderNode[]) => list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
  const flat: FolderNode[] = [];
  const walk = (list: FolderNode[], depth: number, seen: Set<string>) => {
    for (const n of sort(list)) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      n.depth = depth;
      flat.push(n);
      walk(n.children, depth + 1, seen);
    }
  };
  walk(roots, 0, new Set());
  return { roots, flat };
}

export function useFolders() {
  const folders = useLiveQuery(() => getDb().folders.where('module').equals('documents').toArray(), []);
  return folders ? buildFolderTree(folders) : null;
}

/** Ids da pasta e de todas as suas descendentes. */
export function descendantIds(flat: FolderNode[], id: string): Set<string> {
  const out = new Set<string>([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of flat) {
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
        out.add(f.id);
        changed = true;
      }
    }
  }
  return out;
}

/** Quantidade de versões aguardando extração de texto. */
export function useIndexing(): number {
  const [pending, setPending] = useState(0);
  useEffect(() => onIndexProgress(setPending), []);
  return pending;
}
