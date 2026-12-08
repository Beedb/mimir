import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { MODULE_GROUPS, MODULES } from '@/app/modules';
import { useOnline } from '@/shared/hooks/useOnline';
import { cx } from '@/shared/utilities/cx';
import { QuickRoll } from '@/shared/components/QuickRoll';
import { PwaUpdate } from '@/app/providers/PwaUpdate';
import s from './MainLayout.module.css';

export function MainLayout() {
  const [rollOpen, setRollOpen] = useState(false);
  const online = useOnline();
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

  return (
    <div className={s.shell}>
      <a href="#conteudo" className="sr-only">
        Pular para o conteúdo
      </a>
      <header className={s.masthead}>
        <div className={s.mastRow}>
          <Link to="/" className={s.brand} title="Mímir: início">
            Mímir
          </Link>
          <div className={s.topActions}>
            {!online && (
              <span className={s.offline} title="Sem conexão. O Mímir continua funcionando localmente.">
                Offline
              </span>
            )}
            <button type="button" className={s.topLink} onClick={() => setRollOpen((v) => !v)} title="Rolagem rápida (Ctrl+Shift+D)" aria-pressed={rollOpen}>
              Rolar dados
            </button>
            <NavLink to="/configuracoes" className={({ isActive }) => cx(s.topLink, isActive && s.topLinkActive)}>
              Configurações
            </NavLink>
          </div>
        </div>
        <nav className={s.nav} aria-label="Navegação principal">
          {MODULE_GROUPS.filter((g) => g.id !== 'sistema').map((g) => (
            <div key={g.id} className={s.group} role="group" aria-label={g.label}>
              {MODULES.filter((m) => m.group === g.id).map((m) => (
                <NavLink key={m.id} to={m.path} end={m.path === '/'} className={({ isActive }) => cx(s.link, isActive && s.active)}>
                  {m.short ?? m.label}
                  {m.status === 'planejado' && <span className={s.soon}>Fase {m.phase}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </header>
      <main id="conteudo" className={s.content} tabIndex={-1}>
        <Outlet />
      </main>
      <QuickRoll open={rollOpen} onClose={() => setRollOpen(false)} />
      <PwaUpdate />
    </div>
  );
}
