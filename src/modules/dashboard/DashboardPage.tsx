/**
 * Início: saudação, contagens, últimos assuntos consultados e atividade.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { useSettings } from '@/app/providers/SettingsProvider';
import { getDb } from '@/core/database/db';
import { ButtonLink, Card, uiStyles } from '@/shared/components/uiAll';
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

export function DashboardPage() {
  const { settings } = useSettings();
  const data = useLiveQuery(async () => {
    const db = getDb();
    const [packages, characters, campaigns, recents, history, contents, documents] = await Promise.all([
      db.packages.toArray(),
      db.characters.count(),
      db.campaigns.count(),
      db.recents.orderBy('at').reverse().limit(8).toArray(),
      db.history.orderBy('seq').reverse().limit(6).toArray(),
      db.contents.count(),
      db.documents.count(),
    ]);
    return { packages, characters, campaigns, recents, history, contents, documents };
  }, []);

  const name = settings.general.userName.trim();
  const banner = settings.general.bannerImage;
  const systems = [...new Set((data?.packages ?? []).map((p) => p.system))];
  const pkgSystem = new Map((data?.packages ?? []).map((p) => [p.id, p.system]));

  const stats = [
    { n: data?.packages.length, one: 'pacote', many: 'pacotes', to: '/pacotes' },
    { n: data?.contents, one: 'assunto', many: 'assuntos', to: '/regras' },
    { n: data?.characters, one: 'personagem', many: 'personagens', to: '/personagens' },
    { n: data?.campaigns, one: 'campanha', many: 'campanhas', to: '/campanhas' },
    { n: data?.documents, one: 'documento', many: 'documentos', to: '/documentos' },
  ];

  return (
    <div className={s.grid}>
      <section className={cx(s.banner, s.span12, banner && s.bannerImage)} style={banner ? { backgroundImage: `linear-gradient(90deg, rgba(18,16,17,0.94) 35%, rgba(18,16,17,0.45)), url(${banner})` } : undefined}>
        <h1 className={s.greeting}>
          {greeting()}
          {name ? `, ${name}` : ''}.
        </h1>
        <ul className={s.stats}>
          {stats.map((st) => (
            <li key={st.one}>
              <Link to={st.to}>
                <strong className={s.statNumber}>{st.n ?? '—'}</strong> {st.n === 1 ? st.one : st.many}
              </Link>
            </li>
          ))}
        </ul>
        <div className={uiStyles.row}>
          <ButtonLink to="/regras" variant="primary" icon="grimoire">
            Consultar regras
          </ButtonLink>
          <ButtonLink to="/personagens/novo" icon="plus">
            Novo personagem
          </ButtonLink>
          {!name && (
            <Link to="/configuracoes/geral" className={s.nameLink}>
              Pôr seu nome na saudação
            </Link>
          )}
        </div>
      </section>

      <Card className={s.span8}>
        <h2 className={s.cardTitle}>Consultados por último</h2>
        {data?.recents.length ? (
          <ul className={s.list}>
            {data.recents.map((r) => (
              <li key={r.id}>
                <Link
                  to={
                    r.kind === 'rule'
                      ? `/regras/${pkgSystem.get(r.targetId.split(':')[0] ?? '') ?? ''}/assunto/${encodeURIComponent(r.targetId)}`
                      : r.kind === 'document'
                        ? `/documentos/${r.targetId}/ler`
                        : '/'
                  }
                >{r.label}</Link>
                <span className={uiStyles.muted}>{formatDateTime(r.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={uiStyles.muted}>
            Nada consultado ainda. Os assuntos e documentos abertos aparecem aqui.
            {systems.length > 0 && ' '}
            {systems.length > 0 && <Link to="/regras">Abrir a Biblioteca de Regras</Link>}
          </p>
        )}
      </Card>
      <Card className={s.span4}>
        <h2 className={s.cardTitle}>Atividade</h2>
        {data?.history.length ? (
          <ul className={s.list}>
            {data.history.map((h) => (
              <li key={h.id}>
                <span>{h.summary}</span>
                <span className={uiStyles.muted}>{formatDateTime(h.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={uiStyles.muted}>Nenhuma alteração registrada.</p>
        )}
      </Card>

    </div>
  );
}
