/**
 * Central de Bibliotecas: ponto de entrada para as bibliotecas do Mímir,
 * com totais reais e atalhos de pesquisa.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { getDb } from '@/core/database/db';
import { CardLink, Icon, PageHeader, uiStyles } from '@/shared/components/uiAll';
import { formatDateTime } from '@/shared/utilities/ids';
import { Link } from 'react-router-dom';
import s from './documents.module.css';

export function LibrariesHubPage() {
  const data = useLiveQuery(async () => {
    const db = getDb();
    const [contents, packages, documents, annotations, recents] = await Promise.all([
      db.contents.count(),
      db.packages.count(),
      db.documents.count(),
      db.annotations.count(),
      db.recents.orderBy('at').reverse().filter((r) => r.kind === 'document' || r.kind === 'rule').limit(8).toArray(),
    ]);
    const ruleUids = recents.filter((r) => r.kind === 'rule').map((r) => r.targetId);
    const systems = new Map((await db.contents.bulkGet(ruleUids)).filter(Boolean).map((c) => [c!.uid, c!.system]));
    const links = recents
      .map((r) => ({
        ...r,
        to: r.kind === 'document' ? `/documentos/${r.targetId}/ler` : systems.has(r.targetId) ? `/regras/${systems.get(r.targetId)}/assunto/${encodeURIComponent(r.targetId)}` : null,
      }))
      .filter((r): r is typeof r & { to: string } => !!r.to);
    return { contents, packages, documents, annotations, recents: links };
  }, []);
  return (
    <>
      <PageHeader eyebrow="Bibliotecas" title="Central de Bibliotecas" subtitle="Regras dos seus sistemas e seus documentos, num só lugar." />
      <div className={s.hub}>
        <CardLink to="/regras" className={s.hubCard} ornate>
          <Icon name="grimoire" size={32} className={s.hubIcon} />
          <h2 className={s.hubTitle}>Biblioteca de Regras</h2>
          <span className={uiStyles.muted}>
            {data ? `${data.contents} assunto(s) em ${data.packages} pacote(s)` : '…'}
          </span>
          <span className={uiStyles.muted}>Consulta organizada por sistema, categoria e assunto.</span>
        </CardLink>
        <CardLink to="/documentos" className={s.hubCard} ornate>
          <Icon name="book" size={32} className={s.hubIcon} />
          <h2 className={s.hubTitle}>Biblioteca Documental</h2>
          <span className={uiStyles.muted}>{data ? `${data.documents} documento(s), ${data.annotations} anotação(ões)` : '…'}</span>
          <span className={uiStyles.muted}>PDF, EPUB, DOCX, ODT, Markdown, imagens e mais — com leitores próprios.</span>
        </CardLink>
        <CardLink to="/pacotes" className={s.hubCard}>
          <Icon name="cabinet" size={32} className={s.hubIcon} />
          <h2 className={s.hubTitle}>Pacotes</h2>
          <span className={uiStyles.muted}>O armário: instalar, criar e atualizar o conteúdo dos sistemas.</span>
        </CardLink>
      </div>
      {!!data?.recents.length && (
        <section style={{ marginTop: 'var(--space-6)' }}>
          <h2 style={{ fontSize: 'var(--text-lg)' }}>Abertos recentemente</h2>
          <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 6 }}>
            {data.recents.map((r) => (
              <li key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <Icon name={r.kind === 'document' ? 'book' : 'grimoire'} size={16} />
                <Link to={r.to}>{r.label}</Link>
                <span className={uiStyles.muted} style={{ marginLeft: 'auto', fontSize: 'var(--text-xs)' }}>
                  {formatDateTime(r.at)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
