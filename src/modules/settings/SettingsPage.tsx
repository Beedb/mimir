/**
 * Configurações: menu lateral + painel. Salvas automaticamente; cada seção
 * pode ser restaurada individualmente.
 */
import { NavLink, useParams } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { resetSettingsSection } from '@/core/settings/service';
import type { SettingsSection } from '@/core/settings/schema';
import { notify } from '@/core/notifications/notify';
import { Button, PageHeader } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { DocumentsSection, FilesSection, GeneralSection, RulesSection, SearchSection } from './sections/BasicSections';
import { StorageSection } from './sections/StorageSection';
import s from './settings.module.css';

const SECTIONS: { slug: string; key: SettingsSection; label: string }[] = [
  { slug: 'geral', key: 'general', label: 'Geral e aparência' },
  { slug: 'pesquisa', key: 'search', label: 'Pesquisa' },
  { slug: 'arquivos', key: 'files', label: 'Gerenciamento de arquivos' },
  { slug: 'armazenamento', key: 'storage', label: 'Armazenamento e privacidade' },
  { slug: 'regras', key: 'rules', label: 'Regras' },
  { slug: 'documentos', key: 'documents', label: 'Documentos' },
];

export function SettingsPage() {
  const { section = 'geral' } = useParams();
  const current = SECTIONS.find((x) => x.slug === section) ?? SECTIONS[0]!;
  const confirm = useConfirm();

  const reset = async () => {
    const ok = await confirm({ title: `Restaurar "${current.label}"`, message: 'Os valores desta seção voltarão ao padrão. As demais seções não serão alteradas.', confirmLabel: 'Restaurar padrões' });
    if (!ok) return;
    await resetSettingsSection(current.key);
    notify.success('Padrões restaurados.');
  };

  return (
    <>
      <PageHeader eyebrow="Sistema" title="Configurações" subtitle="As alterações são salvas automaticamente." />
      <div className={s.layout}>
        <nav className={s.menu} aria-label="Seções de configuração">
          {SECTIONS.map((x) => (
            <NavLink key={x.slug} to={`/configuracoes/${x.slug}`} className={({ isActive }) => cx(s.menuItem, (isActive || (x.slug === 'geral' && !section)) && s.menuActive)}>
              {x.label}
            </NavLink>
          ))}
        </nav>
        <section className={s.panel} aria-labelledby="settings-title">
          <div className={s.panelHead}>
            <h2 id="settings-title">{current.label}</h2>
            <Button size="sm" variant="ghost" icon="refresh" onClick={() => void reset()}>
              Restaurar padrões da seção
            </Button>
          </div>
          {current.key === 'general' && <GeneralSection />}
          {current.key === 'search' && <SearchSection />}
          {current.key === 'files' && <FilesSection />}
          {current.key === 'storage' && <StorageSection />}
          {current.key === 'rules' && <RulesSection />}
          {current.key === 'documents' && <DocumentsSection />}
        </section>
      </div>
    </>
  );
}
