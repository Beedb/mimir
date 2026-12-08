import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { getDb } from '@/core/database/db';
import { getSystem, listSystems, resolveSystem } from '@/systems/registry';
import { Badge, ButtonLink, EmptyState, PageHeader, uiStyles } from '@/shared/components/uiAll';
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
        title="Biblioteca de Regras"
        subtitle="Escolha um sistema. O conteúdo vem dos pacotes instalados."
        actions={
          <ButtonLink to="/pacotes">
            Gerenciar pacotes
          </ButtonLink>
        }
      />

      <section className={s.section} aria-labelledby="lib-systems">
        <h2 id="lib-systems" className="sr-only">
          Sistemas
        </h2>
        <ul className={uiStyles.sumario}>
          {systems.map((sys) => {
            const c = data?.counts.get(sys.id);
            return (
              <li key={sys.id} className={uiStyles.sumarioTop}>
                <Link to={`/regras/${sys.id}`}>
                  <span className={uiStyles.sumarioName}>{sys.name}</span>
                  {sys.status === 'planejado' && <Badge tone="warning">Adaptador pendente</Badge>}
                  <span className={uiStyles.sumarioLead} />
                  <span className={uiStyles.sumarioNum}>{c ? `${c.subjects} assuntos · ${c.packages} ${c.packages === 1 ? 'pacote' : 'pacotes'}` : 'nenhum pacote'}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {data && (data.favorites.length > 0 || data.recents.length > 0) ? (
        <>
          {data.favorites.length > 0 && (
            <section className={s.section}>
              <h2 className={uiStyles.ruleTitle}>Favoritos</h2>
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
              <h2 className={uiStyles.ruleTitle}>Consultados por último</h2>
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
            <EmptyState icon="grimoire" title="Nenhum conteúdo para consultar ainda" actions={<ButtonLink to="/pacotes" variant="primary" icon="cabinet">Ver pacotes</ButtonLink>}>
              <p>Crie ou importe pacotes para preencher a biblioteca. O Mímir não inclui conteúdo de regras por conta própria.</p>
            </EmptyState>
          </section>
        )
      )}
    </>
  );
}
