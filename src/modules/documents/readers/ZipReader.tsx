/**
 * Visualização de um ZIP guardado como documento: lista do conteúdo e opção de
 * importar os arquivos para a biblioteca (com revisão).
 */
import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { listZipEntries, safeEntryPath, type ZipEntryInfo } from '@/core/documents/zip';
import { Button } from '@/shared/components/uiAll';
import { formatBytes } from '@/shared/utilities/ids';
import type { ReaderHandle, ReaderProps } from './types';
import s from './reader.module.css';

export const ZipReader = forwardRef<ReaderHandle, ReaderProps & { onImport(): void }>(function ZipReader({ blob, onReady, onLocation, onError, onImport }, ref) {
  const [entries, setEntries] = useState<ZipEntryInfo[] | null>(null);
  useEffect(() => {
    listZipEntries(blob)
      .then((e) => {
        setEntries(e);
        onReady({ toc: [], total: 1, unit: null, canHighlight: false, canPrint: false, zoomable: false });
        onLocation({ locator: { page: 1 }, position: 1, progress: 1 });
      })
      .catch((e: Error) => onError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);
  useImperativeHandle(ref, () => ({ goTo() {}, search: async () => 0, showHit() {}, clearSearch() {}, selection: () => null, zoom() {} }));
  if (!entries) return <div className={s.loading}>Lendo ZIP…</div>;
  const files = entries.filter((e) => !e.name.endsWith('/'));
  const total = files.reduce((n, e) => n + e.size, 0);
  return (
    <div className={s.zipList}>
      <p>
        {files.length} arquivo(s), {formatBytes(total)} descompactado.{' '}
        <Button size="sm" variant="primary" icon="upload" onClick={onImport}>
          Importar o conteúdo para a biblioteca
        </Button>
      </p>
      <table>
        <thead>
          <tr>
            <th>Arquivo</th>
            <th>Tamanho</th>
          </tr>
        </thead>
        <tbody>
          {files.slice(0, 2000).map((e) => (
            <tr key={e.name}>
              <td style={{ overflowWrap: 'anywhere', opacity: safeEntryPath(e.name) ? 1 : 0.5 }} title={safeEntryPath(e.name) ? undefined : 'Caminho inseguro — será ignorado na importação'}>
                {e.name}
              </td>
              <td>{formatBytes(e.size)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {files.length > 2000 && <p className={s.small}>Mostrando os primeiros 2000 arquivos.</p>}
    </div>
  );
});
