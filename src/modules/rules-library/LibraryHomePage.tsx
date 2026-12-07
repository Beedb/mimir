import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { getDb } from '@/core/database/db';
import { getSystem, listSystems, resolveSystem } from '@/systems/registry';
import { Badge, ButtonLink, CardLink, EmptyState, Icon, PageHeader, uiStyles } from '@/shared/components/uiAll';
import s from './library.module.css';

export function LibraryHomePage() {
  const data = useLiveQuery(async () => {
    const db = getDb();
    const packages = await db.packages.toArray();
    const counts = new Map<string, { packages: number; subjects: number }>();
    for (const p of packages.filter((x) => x.enabled)) {
      const c = counts.get(p.system) ?? { packages: 0, subjects: 0 };
      c.packages++;
      c.subjects += p.entryCount;
      counts.set(p.system, c);
    }
    const favorites = await db.favorites.where('kind').equals('rule').toArray();
    const recents = (await db.recents.where('kind').equals('rule').reverse().sortBy('at')).slice(0, 12);
    return { counts, favorites, recents, systemsWithPackages: [...new Set(packages.map((p) => p.system))] };
  }, []);

  const systems = listSystems();
  for (const id of data?.systemsWithPackages ?? []) if (!getSystem(id)) systems.push(resolveSystem(id));
  systems.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const systemOf = (uid: string) => uid.split(':')[0];
  const pkgSystem = useLiveQuery(async () => new Map((await getDb().packages.toArray()).map((p) => [p.id, p.system])), []);
  const linkTo = (uid: string) => `/regras/${pkgSystem?.get(systemOf(uid) ?? '') ?? ''}/assunto/${encodeURIComponent(uid)}`;

  return (
    <>
      <PageHeader
        eyebrow="Grimório"
        title="Biblioteca de Regras"
        subtitle="Consulte regras e conteúdos de cada sistema. O conteúdo vem dos pacotes instalados no armário."
        actions={
          <ButtonLink to="/pacotes" icon="cabinet">
            Gerenciar pacotes
          </ButtonLink>
        }
      />

      <section className={s.section} aria-labelledby="lib-systems">
        <h2 id="lib-systems" className="sr-only">
          Sistemas
        </h2>
        <div className={uiStyles.grid} style={{ ['--card-min' as string]: '300px' }}>
          {systems.map((sys) => {
            const c = data?.counts.get(sys.id);
            return (
              <CardLink key={sys.id} to={`/regras/${sys.id}`} className={s.systemCard} ornate={sys.status === 'ativo'} style={{ ['--sys-accent' as string]: sys.accent }}>
                <span className={s.sigil} aria-hidden="true">
                  {sys.shortName}
                </span>
                <div>
                  <h3 className={s.systemName}>{sys.name}</h3>
                  <div className={s.systemMeta}>
                    {sys.status === 'planejado' ? <Badge tone="warning">Adaptador pendente</Badge> : <Badge tone="valid">Adaptador ativo</Badge>}
                    <span>{c ? `${c.subjects} assuntos · ${c.packages} pacote(s)` : 'Nenhum pacote'}</span>
                  </div>
                </div>
              </CardLink>
            );
          })}
        </div>
      </section>

      {data && (data.favorites.length > 0 || data.recents.length > 0) ? (
        <>
          {data.favorites.length > 0 && (
            <section className={s.section}>
              <h2 className={s.sectionTitle}>
                <Icon name="star" size={18} /> Favoritos
              </h2>
              <div className={s.chips}>
                {data.favorites.map((f) => (
                  <Link key={f.id} to={linkTo(f.targetId)} className={s.chip}>
                    {f.label}
                  </Link>
                ))}
              </div>
            </section>
          )}
          {data.recents.length > 0 && (
            <section className={s.section}>
              <h2 className={s.sectionTitle}>
                <Icon name="history" size={18} /> Consultados recentemente
              </h2>
              <div className={s.chips}>
                {data.recents.map((r) => (
                  <Link key={r.id} to={linkTo(r.targetId)} className={s.chip}>
                    {r.label}
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        data &&
        data.counts.size === 0 && (
          <section className={s.section}>
            <EmptyState icon="grimoire" title="Nenhum conteúdo para consultar ainda" actions={<ButtonLink to="/pacotes" variant="primary" icon="cabinet">Abrir o armário de pacotes</ButtonLink>}>
              <p>Crie ou importe pacotes para preencher a biblioteca. O Mímir não inclui conteúdo de regras por conta própria.</p>
            </EmptyState>
          </section>
        )
      )}
    </>
  );
}
