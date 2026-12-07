/**
 * Página única de leitura de um assunto: seções, índice lateral recolhível,
 * referências junto ao conteúdo, campos estruturados e mecânicas declaradas.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { useSettings } from '@/app/providers/SettingsProvider';
import { getDb } from '@/core/database/db';
import { notify } from '@/core/notifications/notify';
import { customizeEntry, deleteEntry, isPackageEditable, systemCategories } from '@/core/packages/repository';
import type { Mechanics, Reference, Section } from '@/core/packages/schema';
import { recordRecent, toggleFavorite } from '@/core/storage/collections';
import { entryTypeOf, resolveSystem } from '@/systems/registry';
import { Badge, Button, ButtonLink, Dialog, EmptyState, Field, Icon, Markdown, OriginBadge, Select, uiStyles } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import s from './library.module.css';

export function SubjectPage() {
  const { systemId = '', uid: rawUid = '' } = useParams();
  const uid = decodeURIComponent(rawUid);
  const { settings, update } = useSettings();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const data = useLiveQuery(async () => {
    const db = getDb();
    const content = await db.contents.get(uid);
    if (!content) return { content: null };
    const [pkg, fav, categories, replacement, original] = await Promise.all([
      db.packages.get(content.packageId),
      db.favorites.get(`rule:${uid}`),
      systemCategories(content.system),
      db.contents.where('overrides').equals(uid).first(),
      content.overrides ? db.contents.get(content.overrides) : Promise.resolve(undefined),
    ]);
    const sources = new Map<string, { title: string; abbreviation?: string; edition?: string }>();
    for (const p of await db.packages.where('system').equals(content.system).toArray()) for (const src of p.manifest.sources) sources.set(src.id, src);
    const editablePackages = (await db.packages.where('system').equals(content.system).toArray()).filter((p) => isPackageEditable(p) && p.id !== content.packageId);
    return { content, pkg, fav: !!fav, categories, sources, replacement, original, editablePackages };
  }, [uid]);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [target, setTarget] = useState('');

  const content = data?.content;
  useEffect(() => {
    if (content) void recordRecent('rule', content.uid, content.title);
  }, [content?.uid, content?.title]); // eslint-disable-line react-hooks/exhaustive-deps

  const toc = useMemo(() => (content ? buildToc(content.data.sections) : []), [content]);

  if (!data) return null;
  if (!content) {
    return (
      <EmptyState icon="scroll" title="Assunto não encontrado" actions={<ButtonLink to={`/regras/${systemId}`}>Voltar ao sistema</ButtonLink>}>
        <p>Ele pode ter sido removido ou o pacote foi desativado.</p>
      </EmptyState>
    );
  }
  const e = content.data;
  const system = resolveSystem(content.system);
  const typeDef = entryTypeOf(content.system, content.type);
  const category = data.categories.find((c) => c.id === content.category);
  const parentCat = category?.parent ? data.categories.find((c) => c.id === category.parent) : undefined;
  const editable = !!data.pkg && isPackageEditable(data.pkg) && (content.origin !== 'official' || !!data.pkg.authoring);
  const tocOpen = settings.rules.tocOpen;
  const showRefs = settings.rules.showReferences;

  const renderRefs = (refs?: Reference[]) =>
    showRefs && refs?.length ? (
      <ul className={s.refs} aria-label="Referências">
        {refs.map((r, i) => (
          <li key={i} className={s.ref}>
            <Icon name="book" size={12} />
            {formatRef(r, data.sources)}
          </li>
        ))}
      </ul>
    ) : null;

  const remove = async () => {
    const ok = await confirm({
      title: 'Excluir assunto',
      message: (
        <>
          Excluir <strong>{e.title}</strong> do pacote {data.pkg?.name}? Esta ação não pode ser desfeita.
        </>
      ),
      danger: true,
      confirmLabel: 'Excluir',
    });
    if (!ok) return;
    try {
      await deleteEntry(content.uid);
      notify.success('Assunto excluído.');
      navigate(`/regras/${content.system}`);
    } catch (err) {
      notify.error('Não foi possível excluir', (err as Error).message);
    }
  };

  const customize = async () => {
    try {
      const rec = await customizeEntry(content.uid, target);
      setCustomizeOpen(false);
      notify.success('Cópia personalizada criada.', 'Ela substitui o original na biblioteca. O original permanece intacto.');
      navigate(`/regras/${rec.system}/editar/${encodeURIComponent(rec.uid)}`);
    } catch (err) {
      notify.error('Não foi possível personalizar', (err as Error).message);
    }
  };

  const fields = e.mechanics?.fields ?? {};
  const fieldRows = Object.entries(fields).filter(([, v]) => v !== '' && v !== undefined && !(Array.isArray(v) && v.length === 0));

  return (
    <div className={cx(s.reader, (!tocOpen || toc.length === 0) && s.readerTocClosed)}>
      <article className={s.article}>
        <nav aria-label="Trilha" className={uiStyles.muted} style={{ fontSize: 'var(--text-sm)' }}>
          <Link to="/regras">Biblioteca</Link> › <Link to={`/regras/${content.system}`}>{system.shortName}</Link>
          {parentCat && (
            <>
              {' '}
              › <Link to={`/regras/${content.system}?cat=${parentCat.id}`}>{parentCat.name}</Link>
            </>
          )}
          {category && (
            <>
              {' '}
              › <Link to={`/regras/${content.system}?cat=${category.id}`}>{category.name}</Link>
            </>
          )}
        </nav>
        <header className={s.articleHeader}>
          <span className={s.subjectType}>{typeDef?.label ?? content.type}</span>
          <h1 className={s.articleTitle}>{e.title}</h1>
          {e.summary && <p className={s.articleSummary}>{e.summary}</p>}
          <div className={uiStyles.row} style={{ marginTop: 12 }}>
            {settings.rules.showOriginBadges && <OriginBadge origin={content.origin} />}
            {data.pkg && (
              <Badge icon="package">
                <Link to={`/pacotes/${encodeURIComponent(data.pkg.id)}`}>{data.pkg.name}</Link>
              </Badge>
            )}
            {(e.tags ?? []).map((t) => (
              <Badge key={t}>{t}</Badge>
            ))}
            <span style={{ flex: 1 }} />
            <Button size="sm" variant="ghost" icon="star" onClick={() => void toggleFavorite('rule', content.uid, e.title)} aria-pressed={data.fav}>
              {data.fav ? 'Favorito' : 'Favoritar'}
            </Button>
            {toc.length > 0 && (
              <Button size="sm" variant="ghost" icon="list" onClick={() => void update('rules', { tocOpen: !tocOpen })}>
                {tocOpen ? 'Ocultar índice' : 'Mostrar índice'}
              </Button>
            )}
            {editable ? (
              <>
                <ButtonLink size="sm" icon="edit" to={`/regras/${content.system}/editar/${encodeURIComponent(content.uid)}`}>
                  Editar
                </ButtonLink>
                <Button size="sm" variant="danger" icon="trash" onClick={() => void remove()}>
                  Excluir
                </Button>
              </>
            ) : (
              <Button size="sm" icon="feather" onClick={() => setCustomizeOpen(true)} title="Criar uma cópia personalizada que substitui este assunto">
                Personalizar
              </Button>
            )}
          </div>
        </header>

        {data.original && (
          <div className={s.notice}>
            <Icon name="layers" size={18} />
            <span>
              Esta é uma versão personalizada que substitui <Link to={`/regras/${content.system}/assunto/${encodeURIComponent(data.original.uid)}`}>o original ({data.original.title})</Link>.
            </span>
          </div>
        )}
        {data.replacement && (
          <div className={s.notice}>
            <Icon name="layers" size={18} />
            <span>
              Na biblioteca, este assunto é substituído pela <Link to={`/regras/${content.system}/assunto/${encodeURIComponent(data.replacement.uid)}`}>versão personalizada</Link>.
            </span>
          </div>
        )}

        {e.image?.startsWith('data:image/') && <img src={e.image} alt="" className={s.heroImage} />}

        {fieldRows.length > 0 && (
          <table className={s.fieldsTable}>
            <tbody>
              {fieldRows.map(([k, v]) => (
                <tr key={k}>
                  <th scope="row">{typeDef?.fields.find((f) => f.key === k)?.label ?? k}</th>
                  <td className="tabular">{Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : String(v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {e.sections.map((sec) => (
          <SectionView key={sec.id} section={sec} depth={0} renderRefs={renderRefs} />
        ))}

        {e.mechanics && <MechanicsView mechanics={e.mechanics} />}

        {e.references?.length ? (
          <section className={s.sectionBlock} id="sec-referencias">
            <h2 className={s.sectionHeading}>Referências</h2>
            {renderRefs(e.references)}
          </section>
        ) : null}

        {e.sections.length === 0 && !fieldRows.length && !e.mechanics && <p className={uiStyles.muted}>Este assunto ainda não tem conteúdo.</p>}
      </article>

      {tocOpen && toc.length > 0 && (
        <aside className={s.toc} aria-label="Índice do assunto">
          <div className={s.menuHead}>Índice</div>
          <TocList items={toc} />
        </aside>
      )}

      <Dialog
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title="Personalizar assunto"
        footer={
          <>
            <Button onClick={() => setCustomizeOpen(false)}>Cancelar</Button>
            <Button variant="primary" disabled={!target} onClick={() => void customize()}>
              Criar cópia personalizada
            </Button>
          </>
        }
      >
        <p>
          Conteúdo oficial é somente leitura. A personalização cria uma cópia em um pacote seu, marcada como personalizada, que substitui o original
          na biblioteca. O original continua intacto e as atualizações do pacote oficial não apagam sua versão.
        </p>
        {data.editablePackages.length ? (
          <Field label="Salvar no pacote" htmlFor="cust-target">
            <Select id="cust-target" value={target} onChange={(ev) => setTarget(ev.target.value)}>
              <option value="">Selecione…</option>
              {data.editablePackages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <p className={uiStyles.muted}>
            Você ainda não tem um pacote editável deste sistema. <Link to="/pacotes">Crie uma extensão</Link> do pacote original primeiro.
          </p>
        )}
      </Dialog>
    </div>
  );
}

function SectionView({ section, depth, renderRefs }: { section: Section; depth: number; renderRefs: (r?: Reference[]) => React.ReactNode }) {
  const Heading = depth === 0 ? 'h2' : depth === 1 ? 'h3' : 'h4';
  return (
    <section className={s.sectionBlock} id={`sec-${section.id}`}>
      <Heading className={depth === 0 ? s.sectionHeading : s.subHeading}>{section.title}</Heading>
      {section.content && <Markdown source={section.content} />}
      {renderRefs(section.references)}
      {section.sections?.map((sub) => (
        <SectionView key={sub.id} section={sub} depth={depth + 1} renderRefs={renderRefs} />
      ))}
    </section>
  );
}

const OP_LABEL = { add: '+', mul: '×', set: '=', min: 'mín.', max: 'máx.' } as const;

function MechanicsView({ mechanics: m }: { mechanics: Mechanics }) {
  const has = m.requirements?.length || m.modifiers?.length || Object.keys(m.formulas ?? {}).length || m.actions?.length || m.progression?.length;
  if (!has) return null;
  return (
    <section className={s.sectionBlock} id="sec-mecanicas">
      <h2 className={s.sectionHeading}>Mecânicas</h2>
      {m.requirements?.length ? (
        <>
          <h3 className={s.subHeading}>Requisitos</h3>
          <ul>
            {m.requirements.map((r, i) => (
              <li key={i}>
                {r.message} <code className={s.mechanic}>{r.expr}</code> {r.severity === 'warning' && <Badge tone="warning">atenção</Badge>}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {m.modifiers?.length ? (
        <>
          <h3 className={s.subHeading}>Modificadores</h3>
          <ul>
            {m.modifiers.map((mod, i) => (
              <li key={i} className={s.mechanic}>
                {mod.target} {OP_LABEL[mod.op]} {mod.value}
                {mod.condition && <> quando {mod.condition}</>}
                {mod.source && <span className={uiStyles.muted}> ({mod.source})</span>}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {Object.keys(m.formulas ?? {}).length ? (
        <>
          <h3 className={s.subHeading}>Fórmulas</h3>
          <ul>
            {Object.entries(m.formulas ?? {}).map(([k, v]) => (
              <li key={k} className={s.mechanic}>
                {k} = {v}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {m.actions?.length ? (
        <>
          <h3 className={s.subHeading}>Ações</h3>
          <ul>
            {m.actions.map((a) => (
              <li key={a.id}>
                <strong>{a.name}</strong>
                {a.costs?.length ? <> · custo: {a.costs.map((c) => `${c.amount} ${c.resource}`).join(', ')}</> : null}
                {a.rolls?.length ? <> · rolagens: {a.rolls.map((r) => <code key={r.id} className={s.mechanic}>{r.expr} </code>)}</> : null}
                {a.effects?.length ? <> · {a.effects.length} efeito(s)</> : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {m.progression?.length ? (
        <>
          <h3 className={s.subHeading}>Progressão</h3>
          <table className={uiStyles.table}>
            <thead>
              <tr>
                <th>Nível</th>
                <th>Concede</th>
                <th>Valores</th>
                <th>Escolhas / notas</th>
              </tr>
            </thead>
            <tbody>
              {m.progression.map((p, i) => (
                <tr key={i}>
                  <td className="tabular">{p.level}</td>
                  <td>{p.grants?.join(', ') ?? '—'}</td>
                  <td className={s.mechanic}>
                    {Object.entries(p.values ?? {})
                      .map(([k, v]) => `${k}: ${v}`)
                      .join('; ') || '—'}
                  </td>
                  <td>{[...(p.choices ?? []).map((c) => `${c.label} (${c.count})`), p.note].filter(Boolean).join(' · ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </section>
  );
}

interface TocItem {
  id: string;
  title: string;
  children: TocItem[];
}

function buildToc(sections: Section[]): TocItem[] {
  return sections.map((sec) => ({ id: sec.id, title: sec.title, children: buildToc(sec.sections ?? []) }));
}

function TocList({ items }: { items: TocItem[] }) {
  return (
    <ol>
      {items.map((it) => (
        <li key={it.id}>
          <a
            href={`#sec-${it.id}`}
            onClick={(ev) => {
              ev.preventDefault();
              document.getElementById(`sec-${it.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          >
            {it.title}
          </a>
          {it.children.length > 0 && <TocList items={it.children} />}
        </li>
      ))}
    </ol>
  );
}

function formatRef(r: Reference, sources: Map<string, { title: string; abbreviation?: string; edition?: string }>): string {
  const src = sources.get(r.source);
  return [
    src ? src.abbreviation ?? src.title : r.source,
    r.edition ?? src?.edition,
    r.chapter && `cap. ${r.chapter}`,
    r.section,
    r.page !== undefined && `p. ${r.page}`,
    r.note,
  ]
    .filter(Boolean)
    .join(' · ');
}
