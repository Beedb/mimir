import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getDb } from '@/core/database/db';
import { notify } from '@/core/notifications/notify';
import { getPackage, installPackage } from '@/core/packages/repository';
import { zId } from '@/core/packages/schema';
import { combinePackages, slugify, uniqueId } from '@/core/packages/transform';
import { resolveSystem } from '@/systems/registry';
import { Button, Checkbox, Dialog, Field, TextInput, uiStyles } from '@/shared/components/ui';

/** Combina pacotes do mesmo sistema em um novo pacote personalizado (os originais não mudam). */
export function CombineDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const packages = useLiveQuery(() => getDb().packages.toArray(), []) ?? [];
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const system = packages.find((p) => p.id === selected[0])?.system;
  const id = uniqueId(slugify(name || 'pacote-combinado'), packages.map((p) => p.id));
  const can = selected.length >= 2 && name.trim() && zId.safeParse(id).success && !busy;

  const run = async () => {
    setBusy(true);
    try {
      const pkgs = await Promise.all(selected.map((s) => getPackage(s)));
      const { pkg, report } = combinePackages(pkgs.filter((p) => !!p), { id, name: name.trim() });
      await installPackage(pkg, 'combined', `Combinação de ${selected.length} pacotes`);
      notify.success(
        `Pacote combinado criado: ${pkg.name}`,
        [
          `${pkg.entries.length} assuntos, ${pkg.categories.length} categorias.`,
          report.renamedEntries.length ? `${report.renamedEntries.length} assunto(s) renomeado(s) por conflito de id.` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      );
      onClose();
      setSelected([]);
      setName('');
      navigate(`/pacotes/${encodeURIComponent(pkg.id)}`);
    } catch (e) {
      notify.error('Não foi possível combinar', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Combinar pacotes"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" icon="merge" disabled={!can} onClick={() => void run()}>
            Combinar
          </Button>
        </>
      }
    >
      <p className={uiStyles.muted}>
        Cria um novo pacote personalizado reunindo o conteúdo dos selecionados. Categorias com o mesmo id são unificadas; assuntos com ids
        repetidos são renomeados. Os pacotes originais não são alterados.
      </p>
      <Field label="Pacotes (mesmo sistema)">
        <div>
          {packages.map((p) => (
            <Checkbox
              key={p.id}
              label={`${p.name} · v${p.version} · ${resolveSystem(p.system).shortName}`}
              checked={selected.includes(p.id)}
              disabled={!!system && p.system !== system && !selected.includes(p.id)}
              onChange={(e) => setSelected((cur) => (e.target.checked ? [...cur, p.id] : cur.filter((x) => x !== p.id)))}
            />
          ))}
          {packages.length < 2 && <p className={uiStyles.muted}>São necessários ao menos dois pacotes instalados.</p>}
        </div>
      </Field>
      <Field label="Nome do novo pacote" htmlFor="comb-name" help={`Identificador: ${id}`}>
        <TextInput id="comb-name" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
    </Dialog>
  );
}
