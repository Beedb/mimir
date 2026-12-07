/**
 * Ferramentas do mestre: painel geral e páginas individuais, com o sistema
 * de referência escolhido uma vez para todas (tabelas, assuntos, geradores).
 */
import { NavLink, Outlet } from 'react-router-dom';
import { resolveSystem } from '@/systems/registry';
import { PageHeader, Select } from '@/shared/components/uiAll';
import { cx } from '@/shared/utilities/cx';
import { useGmSystemState, useInstalledSystems, useSystemRules, type GmCtx } from './useGm';
import s from './gm.module.css';

export const GM_PAGES = [
  { path: '', label: 'Painel', end: true },
  { path: 'dados', label: 'Dados' },
  { path: 'calculadoras', label: 'Calculadoras' },
  { path: 'tabelas', label: 'Tabelas' },
  { path: 'consulta', label: 'Consulta de regras' },
  { path: 'geradores', label: 'Geradores' },
  { path: 'listas', label: 'Listas' },
  { path: 'salvos', label: 'Resultados salvos' },
  { path: 'preparacoes', label: 'Preparações' },
] as const;

export function GmLayout() {
  const [system, setSystem] = useGmSystemState();
  const installed = useInstalledSystems();
  const rules = useSystemRules(system);
  const options = [...new Set([...(installed ?? []), system])];
  const ctx: GmCtx = { system, rules };
  return (
    <>
      <PageHeader eyebrow="Mestre" title="Ferramentas do Mestre" subtitle="Utilitários, geradores e preparação de sessões, usando as tabelas e os assuntos dos pacotes instalados." />
      <nav className={s.nav} aria-label="Ferramentas do mestre">
        {GM_PAGES.map((p) => (
          <NavLink key={p.path} to={p.path ? `/mestre/${p.path}` : '/mestre'} end={'end' in p} className={({ isActive }) => cx(s.navLink, isActive && s.navLinkActive)}>
            {p.label}
          </NavLink>
        ))}
        <span className={s.navSpacer} />
        <label className={s.systemPick}>
          Sistema
          <Select value={system} onChange={(e) => setSystem(e.target.value)} aria-label="Sistema de referência">
            {options.map((id) => (
              <option key={id} value={id}>
                {resolveSystem(id).name}
              </option>
            ))}
          </Select>
        </label>
      </nav>
      <Outlet context={ctx} />
    </>
  );
}
