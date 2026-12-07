/**
 * Histórico de versões: snapshots, comparação com a versão atual e restauração.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import type { PackageRecord, PackageVersionRecord } from '@/core/database/types';
import { bumpVersion, diffPackages, type PackageDiff } from '@/core/packages/diff';
import { commitVersion, getPackage, listVersions, restoreVersion } from '@/core/packages/repository';
import { notify } from '@/core/notifications/notify';
import { Badge, Button, Card, Dialog, Field, TextInput, uiStyles } from '@/shared/components/uiAll';
import { formatDateTime } from '@/shared/utilities/ids';
import { DiffReview } from './DiffReview';

export function VersionsTab({ rec, editable }: { rec: PackageRecord; editable: boolean }) {
  const versions = useLiveQuery(() => listVersions(rec.id), [rec.id, rec.rev]) ?? [];
  const [compare, setCompare] = useState<{ v: PackageVersionRecord; diff: PackageDiff } | null>(null);
  const [newVersion, setNewVersion] = useState(bumpVersion(rec.version, 'minor'));
  const [note, setNote] = useState('');
  const confirm = useConfirm();

  const openCompare = async (v: PackageVersionRecord) => {
    const current = await getPackage(rec.id);
    if (current) setCompare({ v, diff: diffPackages(v.snapshot, current) });
  };

  const restore = async (v: PackageVersionRecord) => {
    const ok = await confirm({
      title: `Restaurar versão ${v.version}`,
      message: 'O conteúdo atual será substituído por esta versão. O estado atual continua no histórico de versões e pode ser restaurado depois.',
      confirmLabel: 'Restaurar',
    });
    if (!ok) return;
    try {
      await restoreVersion(v.id);
      notify.success(`Versão ${v.version} restaurada.`);
    } catch (e) {
      notify.error('Falha ao restaurar', (e as Error).message);
    }
  };

  const commit = async () => {
    try {
      await commitVersion(rec.id, newVersion, note || undefined);
      notify.success(`Versão ${newVersion} registrada.`);
      setNote('');
      setNewVersion(bumpVersion(newVersion, 'minor'));
    } catch (e) {
      notify.error('Não foi possível registrar a versão', (e as Error).message);
    }
  };

  return (
    <div className={uiStyles.stack}>
      {editable && (
        <Card>
          <h3>Registrar nova versão</h3>
          <p className={uiStyles.muted}>Salva um retrato do pacote no histórico. Útil antes de exportar ou de grandes mudanças.</p>
          <div className={uiStyles.row} style={{ alignItems: 'flex-end' }}>
            <div style={{ width: 160 }}>
              <Field label="Versão" htmlFor="v-num" error={/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(newVersion) ? null : 'Formato 1.0.0'}>
                <TextInput id="v-num" mono value={newVersion} onChange={(e) => setNewVersion(e.target.value)} />
              </Field>
            </div>
            <div style={{ flex: 1, minWidth: 200 }}>
              <Field label="Nota" htmlFor="v-note">
                <TextInput id="v-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="O que mudou?" />
              </Field>
            </div>
            <Button variant="primary" icon="versions" style={{ marginBottom: 16 }} onClick={() => void commit()} disabled={!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(newVersion)}>
              Registrar
            </Button>
          </div>
        </Card>
      )}
      <table className={uiStyles.table}>
        <thead>
          <tr>
            <th>Versão</th>
            <th>Data</th>
            <th>Nota</th>
            <th>Integridade</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {versions.map((v, i) => (
            <tr key={v.id}>
              <td>
                <code>v{v.version}</code> {i === 0 && <Badge tone="valid">mais recente</Badge>}
              </td>
              <td>{formatDateTime(v.installedAt)}</td>
              <td>{v.note ?? '—'}</td>
              <td>
                <code style={{ fontSize: 11 }}>{v.hash.slice(0, 12)}</code> {v.hash === rec.hash && <Badge>= atual</Badge>}
              </td>
              <td>
                <div className={uiStyles.row}>
                  <Button size="sm" variant="ghost" onClick={() => void openCompare(v)}>
                    Comparar com atual
                  </Button>
                  {v.hash !== rec.hash && (
                    <Button size="sm" variant="ghost" icon="history" onClick={() => void restore(v)}>
                      Restaurar
                    </Button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Dialog open={!!compare} onClose={() => setCompare(null)} title={compare ? `v${compare.v.version} → atual` : ''} wide>
        {compare && <DiffReview diff={compare.diff} readOnly />}
      </Dialog>
    </div>
  );
}
