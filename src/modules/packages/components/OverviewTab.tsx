import { useEffect, useState } from 'react';
import type { PackageRecord } from '@/core/database/types';
import { notify } from '@/core/notifications/notify';
import { updateManifest } from '@/core/packages/repository';
import type { ContentOrigin } from '@/core/packages/schema';
import { resolveSystem } from '@/systems/registry';
import { Button, Card, Field, Markdown, Select, TextArea, TextInput, uiStyles } from '@/shared/components/uiAll';
import { formatDateTime } from '@/shared/utilities/ids';
import { Stat } from './ImportDialog';
import s from '../packages.module.css';

const INSTALLED_FROM = {
  import: 'Importado',
  created: 'Criado no Mímir',
  duplicate: 'Duplicado',
  combined: 'Combinação de pacotes',
  extension: 'Extensão criada no Mímir',
  restore: 'Restaurado',
} as const;

export function OverviewTab({ rec, editable }: { rec: PackageRecord; editable: boolean }) {
  const m = rec.manifest;
  const [name, setName] = useState(m.name);
  const [description, setDescription] = useState(m.description ?? '');
  const [authors, setAuthors] = useState((m.authors ?? []).join(', '));
  const [license, setLicense] = useState(m.license ?? '');
  const [origin, setOrigin] = useState<ContentOrigin>(m.origin);
  useEffect(() => {
    setName(m.name);
    setDescription(m.description ?? '');
    setAuthors((m.authors ?? []).join(', '));
    setLicense(m.license ?? '');
    setOrigin(m.origin);
  }, [m.name, m.description, m.authors, m.license, m.origin]);

  const dirty = name !== m.name || description !== (m.description ?? '') || authors !== (m.authors ?? []).join(', ') || license !== (m.license ?? '') || origin !== m.origin;

  const save = async () => {
    try {
      await updateManifest(rec.id, {
        name: name.trim() || m.name,
        description: description || undefined,
        authors: authors
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
        license: license || undefined,
        origin,
      });
      notify.success('Informações salvas.');
    } catch (e) {
      notify.error('Não foi possível salvar', (e as Error).message);
    }
  };

  return (
    <div className={uiStyles.stack}>
      <div className={s.summaryGrid}>
        <Stat value={rec.entryCount} label="Assuntos" />
        <Stat value={m.categories.length} label="Categorias" />
        <Stat value={m.sources.length} label="Fontes" />
        <Stat value={Object.keys(m.rules?.formulas ?? {}).length} label="Fórmulas" />
        <Stat value={m.rules?.tables?.length ?? 0} label="Tabelas" />
      </div>
      <Card>
        <dl className={s.formGrid} style={{ margin: 0 }}>
          <div>
            <dt className={uiStyles.label}>Sistema</dt>
            <dd style={{ margin: '0 0 12px' }}>{resolveSystem(rec.system).name}</dd>
          </div>
          <div>
            <dt className={uiStyles.label}>Procedência</dt>
            <dd style={{ margin: '0 0 12px' }}>{INSTALLED_FROM[rec.installedFrom]}</dd>
          </div>
          <div>
            <dt className={uiStyles.label}>Instalado em</dt>
            <dd style={{ margin: '0 0 12px' }}>{formatDateTime(rec.createdAt)}</dd>
          </div>
          <div>
            <dt className={uiStyles.label}>Integridade (SHA-256)</dt>
            <dd style={{ margin: '0 0 12px' }}>
              <code style={{ fontSize: 11, wordBreak: 'break-all' }}>{rec.hash.slice(0, 32)}…</code>
            </dd>
          </div>
          {m.dependencies?.length ? (
            <div>
              <dt className={uiStyles.label}>Dependências</dt>
              <dd style={{ margin: '0 0 12px' }}>{m.dependencies.map((d) => `${d.id}${d.minVersion ? ` ≥ ${d.minVersion}` : ''}`).join(', ')}</dd>
            </div>
          ) : null}
        </dl>
      </Card>
      {editable ? (
        <Card>
          <div className={s.formGrid}>
            <Field label="Nome" htmlFor="ov-name">
              <TextInput id="ov-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
            </Field>
            <Field label="Tipo de conteúdo" htmlFor="ov-origin">
              <Select id="ov-origin" value={origin} onChange={(e) => setOrigin(e.target.value as ContentOrigin)}>
                <option value="homebrew">Homebrew</option>
                <option value="custom">Personalizado</option>
                <option value="official">Oficial</option>
              </Select>
            </Field>
            <Field label="Autores" htmlFor="ov-authors" help="Separados por vírgula">
              <TextInput id="ov-authors" value={authors} onChange={(e) => setAuthors(e.target.value)} />
            </Field>
            <Field label="Licença / observação de uso" htmlFor="ov-license">
              <TextInput id="ov-license" value={license} onChange={(e) => setLicense(e.target.value)} />
            </Field>
          </div>
          <Field label="Descrição (Markdown)" htmlFor="ov-desc">
            <TextArea id="ov-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={5} />
          </Field>
          <Button variant="primary" icon="check" disabled={!dirty} onClick={() => void save()}>
            Salvar informações
          </Button>
        </Card>
      ) : (
        m.description && (
          <Card>
            <Markdown source={m.description} />
          </Card>
        )
      )}
    </div>
  );
}
