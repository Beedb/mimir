import type { SheetIssue } from '@/systems/types';
import { Badge, Button, uiStyles } from '@/shared/components/uiAll';
import s from '../characters.module.css';

const LABEL = { warning: 'Atenção', invalid: 'Inválido' } as const;

/** Problemas de validação em três estados, com liberação opcional como exceção do mestre. */
export function IssueList({ issues, onToggleException }: { issues: SheetIssue[]; onToggleException?: (id: string, waive: boolean) => void }) {
  if (!issues.length) {
    return (
      <p>
        <Badge tone="valid" icon="check">
          Válido
        </Badge>{' '}
        <span className={uiStyles.muted}>Nenhum problema encontrado.</span>
      </p>
    );
  }
  return (
    <ul className={s.issues}>
      {issues.map((i) => (
        <li key={i.id} className={s.issue}>
          <Badge tone={i.waived ? 'accent' : i.state}>{i.waived ? 'Exceção' : LABEL[i.state]}</Badge>
          <span>{i.message}</span>
          {onToggleException && (
            <Button size="sm" variant="ghost" onClick={() => onToggleException(i.id, !i.waived)}>
              {i.waived ? 'Remover exceção' : 'Liberar exceção'}
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
