/**
 * Início: saudação, o que há na estante, sumário dos sistemas, últimos consultados e atividade.
 */
import { Fragment, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { useSettings } from '@/app/providers/SettingsProvider';
import { getDb } from '@/core/database/db';
import { systemCategories, systemContents } from '@/core/packages/repository';
import { listSystems, resolveSystem } from '@/systems/registry';
import { ButtonLink, uiStyles } from '@/shared/components/uiAll';
import { formatDateTime } from '@/shared/utilities/ids';
import { cx } from '@/shared/utilities/cx';
import s from './dashboard.module.css';

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Boa madrugada';
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Frase de abertura com o que há na estante. */
function lede(systemNames: string[], subjects: number, characters: number, campaigns: number): ReactNode {
  const who = characters ? plural(characters, 'personagem', 'personagens') : 'nenhum personagem';
  const where = campaigns ? plural(campaigns, 'campanha', 'campanhas') : 'nenhuma campanha';
  if (!systemNames.length) return <>A estante está vazia. Instale um pacote para consultar regras e criar personagens.</>;
  return (
    <>
      Na estante:{' '}
      {systemNames.map((n, i) => (
        <span key={n}>
          {i > 0 && (i === systemNames.length - 1 ? ' e ' : ', ')}
          <b>{n}</b>
        </span>
      ))}
      , com {plural(subjects, 'assunto', 'assuntos')}. {who.charAt(0).toUpperCase() + who.slice(1)} e {where}.
    </>
  );
}

export function DashboardPage() {
  const { settings } = useSettings();
  const data = useLiveQuery(async () => {
    const db = getDb();
    const [packages, characters, campaigns, recents, history] = await Promise.all([
      db.packages.toArray(),
      db.characters.count(),
      db.campaigns.count(),
      db.recents.orderBy('at').reverse().limit(6).toArray(),
      db.history.orderBy('seq').reverse().limit(5).toArray(),
    ]);
    const active = [...new Set(packages.filter((p) => p.enabled).map((p) => p.system))];
    const shelves = await Promise.all(
      active.map(async (system) => {
        const [categories, contents] = await Promise.all([systemCategories(system), systemContents(system)]);
        const parentOf = new Map(categories.map((c) => [c.id, c.parent]));
        const count = new Map<string, number>();
        for (const c of contents) {
          count.set(c.category, (count.get(c.category) ?? 0) + 1);
          const parent = parentOf.get(c.category);
          if (parent) count.set(parent, (count.get(parent) ?? 0) + 1);
        }
        const tops = categories.filter((c) => !c.parent || !parentOf.has(c.parent));
        return { system, total: contents.length, tops: tops.map((t) => ({ id: t.id, name: t.name, count: count.get(t.id) ?? 0 })) };
      }),
    );
    return { packages, characters, campaigns, recents, history, shelves };
  }, []);

  const name = settings.general.userName.trim();
  const banner = settings.general.bannerImage;
  const pkgSystem = new Map((data?.packages ?? []).map((p) => [p.id, p.system]));
  const shelves = data?.shelves ?? [];
  const missing = listSystems().filter((sys) => !shelves.some((sh) => sh.system === sys.id));
  const subjects = shelves.reduce((n, sh) => n + sh.total, 0);
  const recentLink = (r: { kind: string; targetId: string }) =>
    r.kind === 'rule'
      ? `/regras/${pkgSystem.get(r.targetId.split(':')[0] ?? '') ?? ''}/assunto/${encodeURIComponent(r.targetId)}`
      : r.kind === 'document'
        ? `/documentos/${r.targetId}/ler`
        : '/';

  return (
    <div className={s.page}>
      <div className={s.main}>
        <section className={cx(s.opening, banner && s.withBanner)} style={banner ? { backgroundImage: `linear-gradient(90deg, var(--bg) 40%, transparent), url(${banner})` } : undefined}>
          <h1 className={s.greeting}>
            {greeting()}
            {name ? `, ${name}` : ''}.
          </h1>
          {data && <p className={s.lede}>{lede(shelves.map((sh) => resolveSystem(sh.system).name), subjects, data.characters, data.campaigns)}</p>}
          <div className={s.actions}>
            <ButtonLink to="/regras" variant="primary">
              Consultar regras
            </ButtonLink>
            <ButtonLink to="/personagens/novo">Novo personagem</ButtonLink>
            {!name && (
              <Link to="/configuracoes/geral" className={s.nameLink}>
                Pôr seu nome na saudação
              </Link>
            )}
          </div>
        </section>

        <section>
          <h2 className={uiStyles.ruleTitle}>Sumário</h2>
          <ul className={uiStyles.sumario}>
            {shelves.map((sh) => (
              <Fragment key={sh.system}>
                <li className={uiStyles.sumarioTop}>
                  <Link to={`/regras/${sh.system}`}>
                    <span className={uiStyles.sumarioName}>{resolveSystem(sh.system).name}</span>
                    <span className={uiStyles.sumarioLead} />
                    <span className={uiStyles.sumarioNum}>{sh.total}</span>
                  </Link>
                </li>
                {sh.tops.map((t) => (
                  <li key={t.id} className={uiStyles.sumarioSub}>
                    <Link to={`/regras/${sh.system}?cat=${t.id}`}>
                      <span className={uiStyles.sumarioName}>{t.name}</span>
                      <span className={uiStyles.sumarioLead} />
                      <span className={uiStyles.sumarioNum}>{t.count}</span>
                    </Link>
                  </li>
                ))}
              </Fragment>
            ))}
            {missing.map((sys) => (
              <li key={sys.id} className={uiStyles.sumarioTop}>
                <Link to="/pacotes">
                  <span className={uiStyles.sumarioName}>{sys.name}</span>
                  <span className={uiStyles.sumarioLead} />
                  <span className={uiStyles.sumarioNum}>nenhum pacote</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <aside className={s.side}>
        <h2 className={uiStyles.ruleTitle}>Consultados por último</h2>
        {data?.recents.length ? (
          <ol className={s.recents}>
            {data.recents.map((r) => (
              <li key={r.id}>
                <Link to={recentLink(r)} className={s.recentTitle}>
                  {r.label}
                </Link>
                <span className={s.when}>{formatDateTime(r.at)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className={s.none}>Os assuntos e documentos que você abrir aparecem aqui.</p>
        )}

        <h2 className={uiStyles.ruleTitle}>Atividade</h2>
        {data?.history.length ? (
          <ul className={s.log}>
            {data.history.map((h) => (
              <li key={h.id}>
                <span>{h.summary}</span>
                <span className={s.when}>{formatDateTime(h.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.none}>Nenhuma alteração registrada.</p>
        )}
      </aside>
    </div>
  );
}
