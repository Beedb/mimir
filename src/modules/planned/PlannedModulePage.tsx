/**
 * Página honesta para módulos ainda não implementados: informa a fase prevista
 * e o escopo, sem simular funcionalidades.
 */
import { useLocation } from 'react-router-dom';
import { MODULES } from '@/app/modules';
import { Icon } from '@/shared/components/Icon';
import { Badge, ButtonLink, Card, PageHeader, uiStyles } from '@/shared/components/ui';

export function PlannedModulePage() {
  const { pathname } = useLocation();
  const mod = MODULES.find((m) => m.path !== '/' && pathname.startsWith(m.path));
  if (!mod) return null;
  return (
    <>
      <PageHeader eyebrow="Em construção" title={mod.label} subtitle={mod.description} actions={<Badge tone="accent" icon="history">Fase {mod.phase}</Badge>} />
      <Card ornate>
        <div className={uiStyles.row} style={{ marginBottom: 16, color: 'var(--gold)' }}>
          <Icon name={mod.icon} size={28} />
          <h2 style={{ margin: 0 }}>Este módulo ainda não está disponível</h2>
        </div>
        <p className={uiStyles.muted}>
          O Mímir está sendo construído em fases, a partir de uma fundação sólida. A estrutura de dados deste módulo já existe no banco local,
          mas a interface será entregue na fase {mod.phase}. Nada aqui é simulado.
        </p>
        {mod.planned && (
          <>
            <h3>Previsto</h3>
            <ul>
              {mod.planned.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </>
        )}
        <div className={uiStyles.row} style={{ marginTop: 16 }}>
          <ButtonLink to="/pacotes" icon="cabinet" variant="primary">
            Ir para os pacotes
          </ButtonLink>
          <ButtonLink to="/regras" icon="grimoire">
            Biblioteca de Regras
          </ButtonLink>
        </div>
      </Card>
    </>
  );
}
