/**
 * Gerenciador de um combate: ordem e turnos, recursos, condições/efeitos com
 * duração, registro. Toda alteração é gravada (com histórico para desfazer).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useConfirm } from '@/app/providers/ConfirmProvider';
import { getCampaign } from '@/core/campaigns/repository';
import * as E from '@/core/combat/engine';
import { deleteCombat, getCombat, saveCombat, syncToCharacter, type CombatDraft } from '@/core/combat/repository';
import { COMBAT_STATUS_LABEL, INITIATIVE_MODE_LABEL, type Combatant, type CombatRecord, type InitiativeMode } from '@/core/combat/types';
import { notify } from '@/core/notifications/notify';
import { rollFormula } from '@/core/rules-engine';
import { resolveSystem } from '@/systems/registry';
import { Badge, Button, EmptyState, Field, PageHeader, Select, TextArea } from '@/shared/components/uiAll';
import { AddCombatantDialog } from './components/AddCombatantDialog';
import { CombatantRow } from './components/CombatantRow';
import s from './combat.module.css';

export function CombatPage() {
  const { id = '' } = useParams();
  const combat = useLiveQuery(() => getCombat(id), [id]);
  const campaign = useLiveQuery(() => (combat?.campaignId ? getCampaign(combat.campaignId) : undefined), [combat?.campaignId]);
  const [adding, setAdding] = useState(false);
  const confirm = useConfirm();
  const navigate = useNavigate();
  // Serializa as gravações (cliques rápidos não se sobrepõem).
  const queue = useRef(Promise.resolve());

  if (combat === undefined) return null;
  if (!combat) return <EmptyState title="Combate não encontrado" actions={<Link to="/combate">Voltar aos combates</Link>} />;

  const commit = (fn: (c: CombatRecord) => CombatDraft, summary: string, action = 'editar') => {
    queue.current = queue.current.then(async () => {
      const cur = (await getCombat(id)) ?? combat;
      try {
        const next = fn(cur);
        const saved = await saveCombat(next, summary, action);
        const before = new Map(cur.combatants.map((x) => [x.id, JSON.stringify(x)]));
        for (const cb of saved.combatants) if (before.get(cb.id) !== JSON.stringify(cb)) await syncToCharacter(cb);
      } catch (e) {
        notify.warning((e as Error).message);
      }
    });
    return queue.current;
  };
  const cur = E.current(combat);
  const adapter = resolveSystem(combat.system);
  const rollAll = (onlyMissing: boolean) =>
    commit((c) => {
      let out: CombatRecord = c;
      const parts: string[] = [];
      out = {
        ...out,
        combatants: out.combatants.map((x) => {
          if ((onlyMissing && x.initiative !== null) || !x.initiativeFormula.trim()) return x;
          try {
            const r = rollFormula(x.initiativeFormula);
            parts.push(`${x.name} ${r.total}`);
            return { ...x, initiative: r.total };
          } catch {
            parts.push(`${x.name}: fórmula inválida`);
            return x;
          }
        }),
      };
      if (!parts.length) throw new Error('Nenhum combatente com fórmula de iniciativa para rolar.');
      out = E.logLine(out, `Iniciativa: ${parts.join(', ')}.`);
      return E.applyOrder(out);
    }, 'Iniciativa rolada');

  return (
    <>
      <PageHeader
        eyebrow={campaign ? `Combate · ${campaign.name}` : 'Combate'}
        title={combat.name}
        subtitle={`${adapter.name} · ${COMBAT_STATUS_LABEL[combat.status]} · ${INITIATIVE_MODE_LABEL[combat.initiativeMode]}`}
        actions={
          <>
            <Button icon="plus" onClick={() => setAdding(true)}>
              Combatentes
            </Button>
            <Button
              variant="ghost"
              icon="trash"
              onClick={async () => {
                if (!(await confirm({ title: 'Excluir combate', message: <p>“{combat.name}” será removido (pode ser desfeito pelo histórico).</p>, confirmLabel: 'Excluir', danger: true }))) return;
                await deleteCombat(combat);
                navigate('/combate');
              }}
            >
              Excluir
            </Button>
          </>
        }
      />
      <div className={s.turnBar}>
        <div>
          <div className={s.round}>{combat.round > 0 ? `Rodada ${combat.round}` : 'Antes do combate'}</div>
          <div className={s.turnOf} aria-live="polite">
            {cur ? (
              <>
                Vez de <strong>{cur.name}</strong>
              </>
            ) : combat.status === 'encerrado' ? (
              'Combate encerrado.'
            ) : (
              'Defina a ordem e comece.'
            )}
          </div>
        </div>
        <div className={s.actions}>
          {combat.initiativeMode === 'rolagem' && combat.status !== 'encerrado' && (
            <>
              <Button icon="dice" onClick={() => rollAll(true)}>
                Rolar iniciativa
              </Button>
              <Button size="sm" variant="ghost" onClick={() => rollAll(false)}>
                Rolar de novo (todos)
              </Button>
            </>
          )}
          {combat.status !== 'encerrado' && (
            <>
              <Button icon="chevronLeft" disabled={combat.round === 0} onClick={() => commit((c) => E.previousTurn(c), 'Turno anterior')}>
                Anterior
              </Button>
              <Button variant="primary" icon="chevronRight" onClick={() => commit((c) => E.nextTurn(c), combat.round === 0 ? 'Combate iniciado' : 'Próximo turno')}>
                {combat.round === 0 ? 'Começar' : 'Próximo turno'}
              </Button>
              {combat.round > 0 && (
                <Button
                  variant="ghost"
                  icon="check"
                  onClick={() => commit((c) => E.logLine({ ...c, status: 'encerrado' }, `Combate encerrado na rodada ${c.round}.`), 'Combate encerrado')}
                >
                  Encerrar
                </Button>
              )}
            </>
          )}
          {combat.status === 'encerrado' && (
            <Button icon="refresh" onClick={() => commit((c) => E.logLine({ ...c, status: 'ativo' }, 'Combate retomado.'), 'Combate retomado')}>
              Retomar
            </Button>
          )}
        </div>
      </div>
      <div className={s.layout}>
        <section aria-label="Ordem dos turnos">
          {!combat.combatants.length && (
            <EmptyState icon="swords" title="Sem combatentes" actions={<Button icon="plus" onClick={() => setAdding(true)}>Adicionar combatentes</Button>}>
              Adicione personagens, NPCs, criaturas dos pacotes ou combatentes avulsos.
            </EmptyState>
          )}
          <ol className={s.list}>
            {combat.combatants.map((x, i) => (
              <CombatantRow
                key={x.id}
                combat={combat}
                combatant={x}
                active={cur?.id === x.id}
                first={i === 0}
                last={i === combat.combatants.length - 1}
                commit={commit}
              />
            ))}
          </ol>
        </section>
        <aside className={s.panel} aria-label="Registro e anotações">
          <Field label="Ordem dos turnos" htmlFor="cb-mode">
            <Select
              id="cb-mode"
              value={combat.initiativeMode}
              onChange={(e) => {
                const m = e.target.value as InitiativeMode;
                void commit((c) => E.applyOrder({ ...c, initiativeMode: m }), `Ordem dos turnos: ${INITIATIVE_MODE_LABEL[m]}`);
              }}
            >
              {(Object.keys(INITIATIVE_MODE_LABEL) as InitiativeMode[]).map((m) => (
                <option key={m} value={m}>
                  {INITIATIVE_MODE_LABEL[m]}
                </option>
              ))}
            </Select>
          </Field>
          <p className={s.muted} style={{ margin: 0 }}>
            {combat.initiativeMode === 'livre'
              ? 'A vez segue a ordem da lista; use as setas para reorganizar.'
              : 'A lista é ordenada pela iniciativa (maior primeiro). Empates mantêm a ordem atual — use as setas.'}{' '}
            Combatentes fora de combate são pulados.
          </p>
          <Notes combat={combat} commit={commit} />
          <h2 className={s.panelTitle}>
            Registro <Badge>{combat.log.length}</Badge>
          </h2>
          {!combat.log.length && <p className={s.muted}>Os acontecimentos do combate aparecem aqui.</p>}
          <ol className={s.log} reversed>
            {[...combat.log].reverse().map((l) => (
              <li key={l.id}>
                {l.round > 0 && <span className={s.logRound}>R{l.round}</span>}
                {l.text}
              </li>
            ))}
          </ol>
        </aside>
      </div>
      <AddCombatantDialog
        combat={combat}
        open={adding}
        onClose={() => setAdding(false)}
        onAdd={(list: Combatant[], label: string) => {
          void commit((c) => E.applyOrder(E.logLine({ ...c, combatants: [...c.combatants, ...list] }, `Entrou no combate: ${label}.`)), `Combatentes adicionados: ${label}`);
          notify.success(`Adicionado: ${label}`);
        }}
      />
    </>
  );
}

function Notes({ combat, commit }: { combat: CombatRecord; commit: (fn: (c: CombatRecord) => CombatDraft, summary: string) => Promise<void> }) {
  const [text, setText] = useState(combat.notes);
  return (
    <Field label="Anotações do combate" htmlFor="cb-notes">
      <TextArea
        id="cb-notes"
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== combat.notes && void commit((c) => ({ ...c, notes: text }), 'Anotações do combate')}
      />
    </Field>
  );
}
