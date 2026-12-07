/** Painel geral das ferramentas do mestre. */
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { listGenerated, listLists, listPreps } from '@/core/gm/repository';
import { PREP_STATUS_LABEL } from '@/core/gm/types';
import { rollableTables } from '@/core/gm/tables';
import { Badge, Icon, type IconName } from '@/shared/components/uiAll';
import { formatDateTime } from '@/shared/utilities/ids';
import { GENERATORS } from './generators';
import { useGm } from '../useGm';
import s from '../gm.module.css';

const UTILS: { to: string; icon: IconName; title: string; text: string }[] = [
  { to: 'dados', icon: 'dice', title: 'Dados', text: 'Rolagens com fórmulas (2d6+3, 4d6kh3), repetição e histórico.' },
  { to: 'calculadoras', icon: 'hash', title: 'Calculadoras', text: 'Distribuição de resultados e chance de sucesso contra uma dificuldade.' },
  { to: 'tabelas', icon: 'list', title: 'Tabelas', text: 'Consulta e rolagem das tabelas dos pacotes (tesouros, itens, viagens…).' },
  { to: 'consulta', icon: 'grimoire', title: 'Consulta de regras', text: 'Busca rápida em todos os assuntos do sistema.' },
];

export function GmHomePage() {
  const { system, rules } = useGm();
  const preps = useLiveQuery(() => listPreps(), []);
  const lists = useLiveQuery(() => listLists(), []);
  const saved = useLiveQuery(() => listGenerated(), []);
  const tables = rules ? rollableTables(rules.tables).length : undefined;

  return (
    <>
      <h2 className={s.sectionTitle}>Utilitários</h2>
      <div className={s.grid}>
        {UTILS.map((u) => (
          <Link key={u.to} to={`/mestre/${u.to}`} className={s.tile}>
            <span className={s.tileTitle}>
              <Icon name={u.icon} size={18} /> {u.title}
            </span>
            <p className={s.tileText}>{u.text}</p>
            {u.to === 'tabelas' && tables !== undefined && <span className={s.muted}>{tables} tabela(s) rolável(is) nos pacotes ativos.</span>}
          </Link>
        ))}
      </div>

      <h2 className={s.sectionTitle}>Geradores</h2>
      <div className={s.grid}>
        {GENERATORS.map((g) => (
          <Link key={g.id} to={`/mestre/geradores?g=${g.id}`} className={s.tile}>
            <span className={s.tileTitle}>
              <Icon name={g.icon} size={18} /> {g.label}
            </span>
            <p className={s.tileText}>{g.description}</p>
          </Link>
        ))}
      </div>

      <h2 className={s.sectionTitle}>Preparação e biblioteca pessoal</h2>
      <div className={s.grid}>
        <Link to="/mestre/preparacoes" className={s.tile}>
          <span className={s.tileTitle}>
            <Icon name="feather" size={18} /> Preparações
          </span>
          <p className={s.tileText}>Editor livre e modelos: agenda, eventos, NPCs, encontros e informações-chave.</p>
          {preps && <span className={s.muted}>{preps.length} preparação(ões)</span>}
          {preps?.slice(0, 3).map((p) => (
            <span key={p.id} className={s.muted}>
              {p.title} <Badge>{PREP_STATUS_LABEL[p.status]}</Badge>
            </span>
          ))}
        </Link>
        <Link to="/mestre/listas" className={s.tile}>
          <span className={s.tileTitle}>
            <Icon name="list" size={18} /> Listas aleatórias
          </span>
          <p className={s.tileText}>Suas listas de nomes, eventos, ganchos, missões… usadas pelos geradores.</p>
          {lists && <span className={s.muted}>{lists.length} lista(s)</span>}
        </Link>
        <Link to="/mestre/salvos" className={s.tile}>
          <span className={s.tileTitle}>
            <Icon name="bookmark" size={18} /> Resultados salvos
          </span>
          <p className={s.tileText}>Resultados de geradores guardados na biblioteca pessoal.</p>
          {saved && <span className={s.muted}>{saved.length} resultado(s){saved[0] ? ` · último em ${formatDateTime(saved[0].createdAt)}` : ''}</span>}
        </Link>
        <Link to="/npcs" className={s.tile}>
          <span className={s.tileTitle}>
            <Icon name="users" size={18} /> NPCs e inimigos
          </span>
          <p className={s.tileText}>Biblioteca pessoal de NPCs e inimigos ({system}).</p>
        </Link>
      </div>
    </>
  );
}
