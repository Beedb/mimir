import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { MODULE_GROUPS, MODULES } from '@/app/modules';
import { useSettings } from '@/app/providers/SettingsProvider';
import { Icon } from '@/shared/components/Icon';
import { MimirMark } from '@/shared/components/MimirMark';
import { Button } from '@/shared/components/ui';
import { useOnline } from '@/shared/hooks/useOnline';
import { cx } from '@/shared/utilities/cx';
import { QuickRoll } from '@/shared/components/QuickRoll';
import { PwaUpdate } from '@/app/providers/PwaUpdate';
import s from './MainLayout.module.css';

export function MainLayout() {
  const { settings, update } = useSettings();
  const collapsed = settings.general.sidebarCollapsed;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [rollOpen, setRollOpen] = useState(false);
  const online = useOnline();
  const location = useLocation();

  useEffect(() => setMobileOpen(false), [location.pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && e.shiftKey) {
        e.preventDefault();
        setRollOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const current = [...MODULES].sort((a, b) => b.path.length - a.path.length).find((m) => (m.path === '/' ? location.pathname === '/' : location.pathname.startsWith(m.path)));

  return (
    <div className={cx(s.shell, collapsed && s.collapsed, mobileOpen && s.mobileOpen)}>
      <a href="#conteudo" className="sr-only">
        Pular para o conteúdo
      </a>
      <aside className={s.sidebar} aria-label="Navegação principal">
        <Link to="/" className={s.brand} title="Mímir — início">
          <MimirMark className={s.brandMark} />
          <span className={s.brandName}>MÍMIR</span>
        </Link>
        <nav className={s.nav}>
          {MODULE_GROUPS.map((g) => (
            <div key={g.id} className={s.group}>
              <span className={s.groupLabel}>{g.label}</span>
              {MODULES.filter((m) => m.group === g.id).map((m) => (
                <NavLink key={m.id} to={m.path} end={m.path === '/'} className={({ isActive }) => cx(s.link, isActive && s.active)} title={collapsed ? m.label : undefined}>
                  <Icon name={m.icon} size={19} />
                  <span className={s.linkLabel}>{m.label}</span>
                  {m.status === 'planejado' && <span className={s.soon}>Fase {m.phase}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className={s.sidebarFooter}>
          <Button variant="ghost" size="sm" iconOnly icon={collapsed ? 'chevronRight' : 'chevronLeft'} onClick={() => void update('general', { sidebarCollapsed: !collapsed })}>
            {collapsed ? 'Expandir menu' : 'Recolher menu'}
          </Button>
        </div>
      </aside>
      <div className={s.scrim} onClick={() => setMobileOpen(false)} aria-hidden="true" />
      <div className={s.main}>
        <header className={s.topbar}>
          <Button variant="ghost" iconOnly icon="menu" className={s.mobileMenu} onClick={() => setMobileOpen(true)}>
            Abrir menu
          </Button>
          <span className={s.crumb}>{current?.label ?? 'Mímir'}</span>
          <div className={s.topActions}>
            {!online && (
              <span className={s.offline} title="Sem conexão — o Mímir continua funcionando localmente.">
                <Icon name="moon" size={14} /> Offline
              </span>
            )}
            <Button variant="ghost" icon="dice" onClick={() => setRollOpen((v) => !v)} title="Rolagem rápida (Ctrl+Shift+D)" aria-pressed={rollOpen}>
              Rolar
            </Button>
          </div>
        </header>
        <main id="conteudo" className={s.content} tabIndex={-1}>
          <Outlet />
        </main>
      </div>
      <QuickRoll open={rollOpen} onClose={() => setRollOpen(false)} />
      <PwaUpdate />
    </div>
  );
}
