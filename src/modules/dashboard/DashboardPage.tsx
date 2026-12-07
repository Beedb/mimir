/**
 * Painel pessoal: banner, saudação, atalhos e visão geral (dados reais do banco).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { MODULES } from '@/app/modules';
import { useSettings } from '@/app/providers/SettingsProvider';
import { getDb } from '@/core/database/db';
import { resolveSystem } from '@/systems/registry';
import { Badge, ButtonLink, Card, CardLink, Icon, uiStyles } from '@/shared/components/uiAll';
import { MimirMark } from '@/shared/components/MimirMark';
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
  const shortcuts = MODULES.filter((m) => m.id !== 'dashboard');
  const pkgSystem = new Map((data?.packages ?? []).map((p) => [p.id, p.system]));

  return (
    <div className={s.grid}>
      <section className={cx(s.banner, s.span12)} style={banner ? { backgroundImage: `linear-gradient(90deg, rgba(13,11,12,0.92) 30%, rgba(13,11,12,0.35)), url(${banner})` } : undefined}>
        <MimirMark className={s.bannerMark} />
        <div>
          <span className={uiStyles.eyebrow}>Mímir · poço da sabedoria</span>
          <h1 className={s.greeting}>
            {greeting()}
            {name ? `, ${name}` : ''}.
          </h1>
          <p className={s.bannerText}>Seus sistemas, regras e mesas — guardados localmente, disponíveis mesmo offline.</p>
          <div className={uiStyles.row}>
            <ButtonLink to="/regras" variant="primary" icon="grimoire">
              Abrir o grimório
            </ButtonLink>
            <ButtonLink to="/pacotes" icon="cabinet">
              Armário de pacotes
            </ButtonLink>
            {!name && (
              <ButtonLink to="/configuracoes/geral" variant="ghost" icon="settings">
                Personalizar saudação
              </ButtonLink>
            )}
          </div>
        </div>
      </section>

      <Card className={s.span3}>
        <h2 className={s.cardTitle}>
          <Icon name="package" size={18} /> Pacotes
        </h2>
        <p className={s.big}>{data?.packages.length ?? '—'}</p>
        <p className={uiStyles.muted}>{data?.contents ?? 0} assuntos no total</p>
        <div className={uiStyles.row}>
          {systems.map((sys) => (
            <Badge key={sys}>{resolveSystem(sys).shortName}</Badge>
          ))}
        </div>
      </Card>
      <Card className={s.span3}>
        <h2 className={s.cardTitle}>
          <Icon name="book" size={18} /> Documentos
        </h2>
        <p className={s.big}>{data?.documents ?? '—'}</p>
        <p className={uiStyles.muted}>
          <Link to="/documentos">Abrir a Biblioteca Documental</Link>
        </p>
      </Card>
      <Card className={s.span3}>
        <h2 className={s.cardTitle}>
          <Icon name="person" size={18} /> Personagens
        </h2>
        <p className={s.big}>{data?.characters ?? '—'}</p>
        <p className={uiStyles.muted}>
          <Link to="/personagens">Abrir personagens</Link> • <Link to="/personagens/novo">Criar novo</Link>
        </p>
      </Card>
      <Card className={s.span3}>
        <h2 className={s.cardTitle}>
          <Icon name="scroll" size={18} /> Campanhas
        </h2>
        <p className={s.big}>{data?.campaigns ?? '—'}</p>
        <p className={uiStyles.muted}>
          <Link to="/campanhas">Abrir campanhas</Link> • <Link to="/mestre">Ferramentas do mestre</Link>
        </p>
      </Card>

      <Card className={s.span8}>
        <h2 className={s.cardTitle}>
          <Icon name="history" size={18} /> Conteúdos recentes
        </h2>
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
          <p className={uiStyles.muted}>Os assuntos consultados aparecerão aqui.</p>
        )}
      </Card>
      <Card className={s.span4}>
        <h2 className={s.cardTitle}>
          <Icon name="feather" size={18} /> Atividade
        </h2>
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
          <p className={uiStyles.muted}>Nenhuma operação registrada.</p>
        )}
      </Card>

      <section className={s.span12}>
        <h2 className={s.sectionTitle}>Módulos</h2>
        <div className={s.shortcuts}>
          {shortcuts.map((m) => (
            <CardLink key={m.id} to={m.path} className={cx(s.shortcut, m.status === 'planejado' && s.shortcutPlanned)}>
              <Icon name={m.icon} size={24} />
              <span className={s.shortcutLabel}>{m.label}</span>
              <span className={s.shortcutDesc}>{m.status === 'planejado' ? `Fase ${m.phase}` : m.description}</span>
            </CardLink>
          ))}
        </div>
      </section>
    </div>
  );
}
