/**
 * Editor de assuntos: simples (título, descrição, conteúdo, referências) e
 * estruturado (campos do tipo, seções, propriedades mecânicas, referências).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { useBlocker, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { useSettings } from '@/app/providers/SettingsProvider';
import { getDb } from '@/core/database/db';
import { notify } from '@/core/notifications/notify';
import { isPackageEditable, saveEntry, systemCategories } from '@/core/packages/repository';
import { PACKAGE_LIMITS, zEntry, type ContentOrigin, type Entry, type Mechanics, type Reference, type Section } from '@/core/packages/schema';
import { slugify, uniqueId } from '@/core/packages/transform';
import { resolveSystem } from '@/systems/registry';
import type { FieldDef } from '@/systems/types';
import { Button, ButtonLink, Card, Checkbox, EmptyState, Field, PageHeader, Select, Tabs, TextArea, TextInput, uiStyles } from '@/shared/components/uiAll';
import { formatBytes } from '@/shared/utilities/ids';
import { MechanicsEditor } from './MechanicsEditor';
import { ReferencesEditor } from './ReferencesEditor';
import { hasDeepSections, markdownToSections, sectionsToMarkdown } from './sections';
import { SectionsEditor } from './SectionsEditor';
import s from './editor.module.css';

type Mode = 'simples' | 'estruturado';

export function EntryEditorPage() {
  const { systemId = '', uid: rawUid } = useParams();
  const uid = rawUid ? decodeURIComponent(rawUid) : undefined;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { settings } = useSettings();
  const system = resolveSystem(systemId);

  const ctx = useLiveQuery(async () => {
    const db = getDb();
    const existing = uid ? await db.contents.get(uid) : undefined;
    const packages = (await db.packages.where('system').equals(systemId).toArray()).filter(isPackageEditable);
    const categories = await systemCategories(systemId);
    return { existing: existing ?? null, packages, categories };
  }, [uid, systemId]);

  const [mode, setMode] = useState<Mode>(settings.rules.defaultEditor);
  const [packageId, setPackageId] = useState(params.get('pacote') ?? '');
  const [entry, setEntry] = useState<Entry | null>(null);
  const [idTouched, setIdTouched] = useState(false);
  const [markdown, setMarkdown] = useState('');
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // Inicialização
  useEffect(() => {
    if (!ctx || entry) return;
    if (ctx.existing) {
      setEntry(structuredClone(ctx.existing.data));
      setPackageId(ctx.existing.packageId);
      setMarkdown(sectionsToMarkdown(ctx.existing.data.sections));
      setIdTouched(true);
      if (hasDeepSections(ctx.existing.data.sections)) setMode('estruturado');
    } else {
      const firstType = system.entryTypes[0];
      const cat = params.get('cat') ?? firstType?.defaultCategory ?? ctx.categories[0]?.id ?? '';
      setEntry({ id: '', type: firstType?.id ?? 'regra', title: '', category: cat, sections: [] });
      if (!packageId && ctx.packages.length === 1) setPackageId(ctx.packages[0]!.id);
    }
  }, [ctx, entry, system, params, packageId]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !saving && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void confirm({ title: 'Descartar alterações?', message: 'Há alterações não salvas neste assunto.', confirmLabel: 'Descartar', danger: true }).then((ok) =>
      ok ? blocker.proceed() : blocker.reset(),
    );
  }, [blocker, confirm]);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const pkg = ctx?.packages.find((p) => p.id === packageId);
  const typeDef = system.entryTypes.find((t) => t.id === entry?.type);
  const sources = useMemo(() => pkg?.manifest.sources ?? [], [pkg]);

  if (!ctx || !entry) return null;
  if (ctx.packages.length === 0) {
    return (
      <EmptyState icon="cabinet" title="Nenhum pacote editável" actions={<ButtonLink to="/pacotes" variant="primary">Criar pacote</ButtonLink>}>
        <p>Para criar assuntos de {system.name}, crie um pacote próprio (ou uma extensão de um pacote oficial).</p>
      </EmptyState>
    );
  }
  if (uid && !ctx.existing) {
    return <EmptyState icon="scroll" title="Assunto não encontrado" />;
  }
  if (ctx.existing && !ctx.packages.some((p) => p.id === ctx.existing!.packageId)) {
    return (
      <EmptyState icon="lock" title="Conteúdo somente leitura" actions={<ButtonLink to={`/regras/${systemId}/assunto/${encodeURIComponent(uid!)}`}>Voltar</ButtonLink>}>
        <p>Este assunto pertence a um pacote oficial. Use "Personalizar" na página do assunto para criar uma cópia editável.</p>
      </EmptyState>
    );
  }

  const update = (patch: Partial<Entry>) => {
    setEntry((e) => (e ? { ...e, ...patch } : e));
    setDirty(true);
  };
  const setField = (key: string, v: unknown) => {
    const fields = { ...(entry.mechanics?.fields ?? {}) } as Record<string, unknown>;
    if (v === '' || v === undefined || (Array.isArray(v) && v.length === 0)) delete fields[key];
    else fields[key] = v;
    const mechanics = { ...entry.mechanics, fields: Object.keys(fields).length ? (fields as Mechanics['fields']) : undefined };
    update({ mechanics: cleanMechanics(mechanics) });
  };

  const autoId = (title: string) => uniqueId(slugify(title || 'assunto'), []);
  const effectiveId = idTouched ? entry.id : autoId(entry.title);

  const switchMode = (m: Mode) => {
    if (m === mode) return;
    if (m === 'estruturado') update({ sections: markdownToSections(markdown, entry.sections) });
    else {
      if (hasDeepSections(entry.sections)) {
        notify.warning('Seções em mais de três níveis', 'O editor simples achata os níveis mais profundos. Prefira o estruturado para este assunto.');
      }
      setMarkdown(sectionsToMarkdown(entry.sections));
    }
    setMode(m);
  };

  const onImage = async (file: File) => {
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) {
      notify.error('Formato de imagem não suportado', 'Use PNG, JPG, WEBP ou GIF.');
      return;
    }
    if (file.size > PACKAGE_LIMITS.maxImageDataUrlLength * 0.7) {
      notify.error('Imagem muito grande', `Máximo aproximado de ${formatBytes(PACKAGE_LIMITS.maxImageDataUrlLength * 0.7)}.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => update({ image: String(reader.result) });
    reader.readAsDataURL(file);
  };

  const save = async () => {
    const sections = mode === 'simples' ? markdownToSections(markdown, entry.sections) : entry.sections;
    const candidate: Entry = { ...entry, id: effectiveId, title: entry.title.trim(), sections };
    if (!pkg) {
      setErrors(['Selecione o pacote onde o assunto será salvo.']);
      return;
    }
    const parsed = zEntry.safeParse(candidate);
    if (!parsed.success) {
      setErrors(parsed.error.issues.slice(0, 12).map((i) => `${i.path.join('.') || 'assunto'}: ${i.message}`));
      return;
    }
    if (!ctx.categories.some((c) => c.id === parsed.data.category) && !pkg.manifest.categories.some((c) => c.id === parsed.data.category)) {
      setErrors([`A categoria "${parsed.data.category}" não existe. Crie-a na aba Categorias do pacote.`]);
      return;
    }
    setErrors([]);
    setSaving(true);
    try {
      const rec = await saveEntry(pkg.id, parsed.data, ctx.existing ? { previousId: ctx.existing.entryId } : { isNew: true });
      setDirty(false);
      notify.success(ctx.existing ? 'Assunto atualizado.' : 'Assunto criado.');
      setTimeout(() => navigate(`/regras/${systemId}/assunto/${encodeURIComponent(rec.uid)}`), 0);
    } catch (e) {
      setErrors([(e as Error).message]);
    } finally {
      setSaving(false);
    }
  };

  const allowedOrigins: ContentOrigin[] = pkg?.origin === 'official' ? ['official', 'custom', 'homebrew'] : ['custom', 'homebrew'];
  const tops = ctx.categories.filter((c) => !c.parent);

  return (
    <>
      <PageHeader
        eyebrow={`${system.shortName} · ${ctx.existing ? 'Editar assunto' : 'Novo assunto'}`}
        title={entry.title || (ctx.existing ? 'Sem título' : 'Novo assunto')}
        actions={
          <Button variant="ghost" onClick={() => navigate(-1)}>
            Voltar
          </Button>
        }
      />
      <div className={s.layout}>
        <Tabs<Mode>
          value={mode}
          onChange={switchMode}
          items={[
            { id: 'simples', label: 'Editor simples' },
            { id: 'estruturado', label: 'Editor estruturado' },
          ]}
        />

        <Card>
          <div className={s.grid}>
            <Field label="Pacote" htmlFor="ed-pkg">
              <Select id="ed-pkg" value={packageId} disabled={!!ctx.existing} onChange={(e) => (setPackageId(e.target.value), setDirty(true))}>
                <option value="">Selecione…</option>
                {ctx.packages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Título" htmlFor="ed-title">
              <TextInput id="ed-title" value={entry.title} onChange={(e) => update({ title: e.target.value })} maxLength={300} />
            </Field>
            <Field label="Identificador" htmlFor="ed-id" help="Usado em referências e atualizações.">
              <TextInput
                id="ed-id"
                mono
                value={effectiveId}
                onChange={(e) => {
                  setIdTouched(true);
                  update({ id: e.target.value });
                }}
              />
            </Field>
            <Field label="Tipo" htmlFor="ed-type">
              {system.entryTypes.length ? (
                <Select
                  id="ed-type"
                  value={entry.type}
                  onChange={(e) => {
                    const t = system.entryTypes.find((x) => x.id === e.target.value);
                    update({ type: e.target.value, ...(!ctx.existing && t?.defaultCategory && !params.get('cat') ? { category: t.defaultCategory } : {}) });
                  }}
                >
                  {system.entryTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              ) : (
                <TextInput id="ed-type" mono value={entry.type} onChange={(e) => update({ type: e.target.value })} />
              )}
            </Field>
            <Field label="Categoria" htmlFor="ed-cat">
              <Select id="ed-cat" value={entry.category} onChange={(e) => update({ category: e.target.value })}>
                {!ctx.categories.some((c) => c.id === entry.category) && <option value={entry.category}>{entry.category || 'Selecione…'}</option>}
                {tops.map((t) => [
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>,
                  ...ctx.categories
                    .filter((c) => c.parent === t.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {'   '}
                        {c.name}
                      </option>
                    )),
                ])}
              </Select>
            </Field>
            <Field label="Tipo de conteúdo" htmlFor="ed-origin">
              <Select id="ed-origin" value={entry.origin ?? pkg?.origin ?? 'custom'} onChange={(e) => update({ origin: e.target.value as ContentOrigin })}>
                {allowedOrigins.map((o) => (
                  <option key={o} value={o}>
                    {o === 'official' ? 'Oficial' : o === 'custom' ? 'Personalizado' : 'Homebrew'}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Descrição" htmlFor="ed-summary" help="Resumo curto exibido no card.">
            <TextArea id="ed-summary" rows={2} value={entry.summary ?? ''} onChange={(e) => update({ summary: e.target.value || undefined })} maxLength={2000} />
          </Field>
          <div className={s.grid}>
            <Field label="Tags" htmlFor="ed-tags" help="Separadas por vírgula (use com moderação).">
              <TextInput
                id="ed-tags"
                value={(entry.tags ?? []).join(', ')}
                onChange={(e) =>
                  update({
                    tags: e.target.value
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean)
                      .slice(0, 30),
                  })
                }
              />
            </Field>
            <Field label="Imagem (opcional)" htmlFor="ed-image">
              <div className={uiStyles.row}>
                <input id="ed-image" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => e.target.files?.[0] && void onImage(e.target.files[0])} />
                {entry.image && (
                  <Button size="sm" variant="ghost" icon="trash" onClick={() => update({ image: undefined })}>
                    Remover imagem
                  </Button>
                )}
              </div>
              {entry.image?.startsWith('data:image/') && <img src={entry.image} alt="" className={s.imagePreview} />}
            </Field>
          </div>
        </Card>

        {mode === 'simples' ? (
          <Card>
            <Field label="Conteúdo (Markdown)" htmlFor="ed-content" help='Use "## Título" para criar seções e "### Título" para subseções — elas aparecem no índice lateral.'>
              <TextArea
                id="ed-content"
                rows={18}
                value={markdown}
                onChange={(e) => {
                  setMarkdown(e.target.value);
                  setDirty(true);
                }}
              />
            </Field>
          </Card>
        ) : (
          <>
            {typeDef && typeDef.fields.length > 0 && (
              <Card>
                <h3>Campos de {typeDef.label}</h3>
                <div className={s.grid}>
                  {typeDef.fields.map((f) => (
                    <StructuredField key={f.key} def={f} value={entry.mechanics?.fields?.[f.key]} onChange={(v) => setField(f.key, v)} />
                  ))}
                </div>
              </Card>
            )}
            <Card>
              <h3>Seções</h3>
              <SectionsEditor value={entry.sections} onChange={(sections: Section[]) => update({ sections })} sources={sources} suggested={typeDef?.suggestedSections} />
            </Card>
            <MechanicsEditor value={entry.mechanics ?? {}} typeDef={typeDef} onChange={(m) => update({ mechanics: cleanMechanics(m) })} />
          </>
        )}

        <Card>
          <h3>Referências do assunto</h3>
          <ReferencesEditor value={entry.references ?? []} sources={sources} onChange={(refs: Reference[]) => update({ references: refs.length ? refs : undefined })} />
        </Card>

        {errors.length > 0 && (
          <div className={s.errors} role="alert">
            <strong>Não foi possível salvar:</strong>
            <ul>
              {errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
        )}

        <div className={s.stickyBar}>
          <Button onClick={() => navigate(-1)}>Cancelar</Button>
          <Button variant="primary" icon="check" disabled={saving || !entry.title.trim()} onClick={() => void save()}>
            {ctx.existing ? 'Salvar alterações' : 'Criar assunto'}
          </Button>
        </div>
      </div>
    </>
  );
}

function StructuredField({ def, value, onChange }: { def: FieldDef; value: unknown; onChange: (v: unknown) => void }) {
  const id = `f-${def.key}`;
  switch (def.kind) {
    case 'boolean':
      return <Checkbox label={def.label} checked={value === true} onChange={(e) => onChange(e.target.checked || undefined)} />;
    case 'number':
      return (
        <Field label={def.label} htmlFor={id} help={def.help}>
          <TextInput id={id} type="number" className="tabular" value={typeof value === 'number' ? value : ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
        </Field>
      );
    case 'select':
      return (
        <Field label={def.label} htmlFor={id} help={def.help}>
          <Select id={id} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || undefined)}>
            <option value="">—</option>
            {def.options?.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </Select>
        </Field>
      );
    case 'list':
      return (
        <Field label={def.label} htmlFor={id} help={def.help ?? 'Um item por linha.'}>
          <TextArea
            id={id}
            rows={3}
            value={Array.isArray(value) ? value.join('\n') : ''}
            onChange={(e) =>
              onChange(
                e.target.value
                  .split('\n')
                  .map((x) => x.trim())
                  .filter(Boolean),
              )
            }
          />
        </Field>
      );
    case 'longtext':
      return (
        <Field label={def.label} htmlFor={id} help={def.help}>
          <TextArea id={id} rows={3} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || undefined)} />
        </Field>
      );
    case 'expression':
    case 'text':
    default:
      return (
        <Field label={def.label} htmlFor={id} help={def.help}>
          <TextInput id={id} mono={def.kind === 'expression'} placeholder={def.placeholder} value={typeof value === 'string' || typeof value === 'number' ? String(value) : ''} onChange={(e) => onChange(e.target.value || undefined)} />
        </Field>
      );
  }
}

function cleanMechanics(m: Mechanics): Mechanics | undefined {
  const out = Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));
  return Object.keys(out).length ? (out as Mechanics) : undefined;
}
