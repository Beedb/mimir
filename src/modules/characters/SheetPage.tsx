/**
 * Ficha do personagem: blocos modulares (mover, redimensionar, ocultar), painel
 * de rolagens, histórico com desfazer, subir de nível, ajustes e exportação.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSettings } from '@/app/providers/SettingsProvider';
import { layoutFor, TEMPLATE_LABEL } from '@/core/characters/layout';
import { duplicateCharacter, exportCharacter, getCharacter, logRoll, saveCharacter } from '@/core/characters/repository';
import type { CharacterRecord, SheetLayoutBlock, SheetTemplate } from '@/core/characters/types';
import { notify } from '@/core/notifications/notify';
import { rollFormula, type RollResult } from '@/core/rules-engine';
import { resolveSystem } from '@/systems/registry';
import { Badge, Button, ButtonLink, Card, EmptyState, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import { downloadJson } from '@/shared/utilities/download';
import { cx } from '@/shared/utilities/cx';
import { characterFileName } from './CharactersPage';
import { BLOCK_COMPONENTS, DerivedStats, type BlockProps } from './components/SheetBlocks';
import { PortraitImg, PortraitPicker } from '@/modules/images/Portrait';
import { initialTargeting, type TargetingData } from './components/TargetPanel';
import { AdjustmentsDialog, HistoryDialog, LevelUpDialog } from './components/SheetDialogs';
import { DhLevelUpDialog } from './components/DhLevelUpDialog';
import { signed, useComputedSheet, useSystemRules } from './useCharacterData';
import s from './characters.module.css';

const SIZE_CLASS: Record<SheetLayoutBlock['size'], string> = { 2: s.w2!, 3: s.w3!, 4: s.w4!, 6: s.w6! };

export function SheetPage() {
  const { id = '' } = useParams();
  const c = useLiveQuery(async () => (await getCharacter(id)) ?? null, [id]);
  const rules = useSystemRules(c?.system);
  const sheet = useComputedSheet(c ?? undefined, rules);
  const { settings } = useSettings();
  const navigate = useNavigate();
  const [rolls, setRolls] = useState<RollResult[]>([]);
  const [rollsOpen, setRollsOpen] = useState(false);
  const [formula, setFormula] = useState('1d20');
  const [organizing, setOrganizing] = useState(false);
  const [dialog, setDialog] = useState<null | 'history' | 'adjust' | 'level'>(null);
  const [picking, setPicking] = useState(false);

  const update = useCallback(
    async (patch: Partial<CharacterRecord>, summary: string) => {
      if (!c) return;
      try {
        await saveCharacter({ ...c, ...patch }, summary);
      } catch (e) {
        notify.error('Não foi possível salvar.', (e as Error).message);
      }
    },
    [c],
  );

  const [targeting, setTargeting] = useState<TargetingData>(initialTargeting);
  const roll = useCallback(
    (f: string, label: string): RollResult | undefined => {
      if (!c || !sheet) return undefined;
      try {
        const r = rollFormula(f, { ctx: sheet.context, label });
        setRolls((h) => [r, ...h].slice(0, 50));
        setRollsOpen(true);
        void logRoll(c, r);
        return r;
      } catch (e) {
        notify.error('Fórmula inválida', (e as Error).message);
        return undefined;
      }
    },
    [c, sheet],
  );
  // Rolar de novo a última rolagem (Sortudo, Mestre em Arma…); "best" fica com o melhor dos dois (Foco em Perícia).
  const reroll = useCallback(
    (best: boolean, label: string) => {
      const last = rolls[0];
      if (!last) {
        notify.error('Nenhuma rolagem para repetir.', 'Role o teste antes de usar a habilidade.');
        return;
      }
      const base = last.label?.replace(/ \(de novo.*\)$/, '') ?? last.formula;
      const r = roll(last.formula, `${base} (de novo: ${label})`);
      if (best && r && r.total < last.total) notify.success(`${label}: fica o resultado anterior (${last.total}).`);
    },
    [rolls, roll],
  );

  if (c === undefined) return null;
  if (c === null) {
    return (
      <EmptyState icon="person" title="Personagem não encontrado" actions={<ButtonLink to="/personagens">Voltar aos personagens</ButtonLink>}>
        <p>Ele pode ter sido excluído.</p>
      </EmptyState>
    );
  }
  const adapter = resolveSystem(c.system);
  if (!adapter.character) {
    return (
      <EmptyState icon="person" title="Sistema sem suporte a fichas" actions={<ButtonLink to="/personagens">Voltar</ButtonLink>}>
        <p>O sistema “{c.system}” não tem adaptador de fichas instalado. Exporte o personagem para não perder os dados.</p>
      </EmptyState>
    );
  }
  if (!rules || !sheet) return null;

  const props: Omit<BlockProps, never> = { c, sheet, rules, adapter, update, roll, reroll, targeting: { data: targeting, set: setTargeting } };
  const layout = c.layout;
  const blockDefs = new Map(adapter.sheetBlocks.map((b) => [b.id, b]));
  const setLayout = (blocks: SheetLayoutBlock[], summary: string) => update({ layout: { template: 'personalizado', blocks } }, summary);
  const move = (i: number, dir: -1 | 1) => {
    const blocks = [...layout.blocks];
    const j = i + dir;
    if (j < 0 || j >= blocks.length) return;
    [blocks[i], blocks[j]] = [blocks[j]!, blocks[i]!];
    void setLayout(blocks, 'Bloco da ficha movido');
  };
  const stateTone = sheet.state === 'valid' ? 'valid' : sheet.state;
  const stateLabel = sheet.state === 'valid' ? 'Válido' : sheet.state === 'warning' ? 'Atenção' : 'Inválido';
  const heroLine = [c.classes.map((x) => (c.classes.length > 1 || x.levels !== c.level ? `${x.name} ${x.levels}` : x.name)).join(' / '), c.subclass?.name, c.race?.name, c.origin?.name]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className={s.sheetPage}>
      <div className={s.sheetLayout}>
      <div className={s.sheetSide}>
        <div className={s.sideHead}>
          <span>
            {c.kind === 'template' ? 'Modelo · ' : ''}Nível {c.level}
          </span>
          <span>{adapter.name}</span>
        </div>
        <button type="button" className={s.heroPortrait} title="Trocar retrato" aria-label="Retrato" onClick={() => setPicking(true)}>
          <PortraitImg record={c} alt={`Retrato de ${c.name}`} fallback={<span className={s.heroInitial}>{(c.name || '?').charAt(0).toUpperCase()}</span>} />
        </button>
        <PortraitPicker
          open={picking}
          onClose={() => setPicking(false)}
          current={c.portraitImageId}
          onPick={(v) => void update(v, 'Retrato alterado')}
          onRemove={() => void update({ portrait: undefined, portraitImageId: undefined }, 'Retrato removido')}
        />
        <h1 className={s.sheetTitle}>{c.name || 'Sem nome'}</h1>
        <p className={s.heroLine}>{heroLine || 'Sem classe escolhida'}</p>
        <p className={s.heroMeta}>
          {c.player ? `Jogador: ${c.player}` : null} <Badge tone={stateTone}>{stateLabel}</Badge>
        </p>
        <div className={cx(s.heroActions, s.noPrint)}>
          <button type="button" className={s.textAction} onClick={() => setRollsOpen(!rollsOpen)} aria-pressed={rollsOpen}>
            Rolagens
          </button>
          <button type="button" className={s.textAction} onClick={() => setDialog('level')}>
            Subir de nível
          </button>
          <button type="button" className={s.textAction} onClick={() => setDialog('adjust')}>
            Ajustes
          </button>
          <button type="button" className={s.textAction} onClick={() => setDialog('history')}>
            Histórico
          </button>
          <button type="button" className={s.textAction} onClick={() => setOrganizing(!organizing)} aria-pressed={organizing}>
            {organizing ? 'Concluir' : 'Organizar'}
          </button>
          <button type="button" className={s.textAction} onClick={() => window.print()}>
            Imprimir
          </button>
          <button type="button" className={s.textAction} onClick={() => downloadJson(exportCharacter(c), characterFileName(c), settings.files.exportPretty)}>
            Exportar JSON
          </button>
          <button
            type="button"
            className={s.textAction}
            onClick={async () => {
              await duplicateCharacter(c, { kind: c.kind === 'template' ? 'character' : 'template', name: c.name });
              notify.success(c.kind === 'template' ? 'Personagem criado a partir do modelo.' : 'Modelo salvo.');
            }}
          >
            {c.kind === 'template' ? 'Criar personagem deste modelo' : 'Salvar como modelo'}
          </button>
          <button type="button" className={s.textAction} onClick={() => navigate('/personagens')}>
            Todos os personagens
          </button>
        </div>
        <DerivedStats {...props} />
      </div>

      <div className={s.sheetMain}>
      {organizing && (
        <Card className={cx(s.organizer, s.noPrint)}>
          <label className={s.inlineField}>
            <span>Modelo visual</span>
            <Select value={layout.template} onChange={(e) => update({ layout: layoutFor(e.target.value as SheetTemplate, adapter.sheetBlocks, layout) }, `Modelo visual: ${TEMPLATE_LABEL[e.target.value as SheetTemplate]}`)}>
              {Object.entries(TEMPLATE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </label>
          <p className={uiStyles.muted}>Use as setas para mover, o seletor para a largura e o olho para ocultar. Os modelos visuais mudam só a disposição — nunca as regras.</p>
        </Card>
      )}

      <div className={s.sheetBody}>
        <div className={s.sheetGrid}>
          {layout.blocks.map((b, i) => {
            const def = blockDefs.get(b.id);
            if (!def) return null;
            if (b.hidden && !organizing) return null;
            const Comp = BLOCK_COMPONENTS[def.kind];
            return (
              <section key={b.id} className={cx(s.block, SIZE_CLASS[b.size], b.hidden && s.blockHidden)} aria-label={def.label}>
                <header className={s.blockHead}>
                  <h2 className={s.blockTitle}>{def.label}</h2>
                  {organizing && (
                    <div className={s.blockTools}>
                      <Button size="sm" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Mover ${def.label} para cima`}>
                        ↑
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => move(i, 1)} disabled={i === layout.blocks.length - 1} aria-label={`Mover ${def.label} para baixo`}>
                        ↓
                      </Button>
                      <Select
                        aria-label={`Largura de ${def.label}`}
                        value={b.size}
                        onChange={(e) => setLayout(layout.blocks.map((x) => (x.id === b.id ? { ...x, size: Number(e.target.value) as SheetLayoutBlock['size'] } : x)), 'Bloco redimensionado')}
                      >
                        <option value={2}>1/3</option>
                        <option value={3}>1/2</option>
                        <option value={4}>2/3</option>
                        <option value={6}>Inteira</option>
                      </Select>
                      <Button
                        size="sm"
                        variant="ghost"
                        iconOnly
                        icon="eye"
                        onClick={() => setLayout(layout.blocks.map((x) => (x.id === b.id ? { ...x, hidden: !x.hidden || undefined } : x)), b.hidden ? 'Bloco exibido' : 'Bloco ocultado')}
                      >
                        {b.hidden ? `Mostrar ${def.label}` : `Ocultar ${def.label}`}
                      </Button>
                    </div>
                  )}
                </header>
                {!b.hidden && Comp && <Comp {...props} />}
                {b.hidden && <p className={uiStyles.muted}>Oculto.</p>}
              </section>
            );
          })}
        </div>

        {rollsOpen && (
          <aside className={cx(s.rollPanel, s.noPrint)} aria-label="Rolagens">
            <header className={s.blockHead}>
              <h2 className={s.blockTitle}>Rolagens</h2>
              <Button size="sm" variant="ghost" icon="x" iconOnly onClick={() => setRollsOpen(false)}>
                Fechar rolagens
              </Button>
            </header>
            <form
              className={uiStyles.row}
              onSubmit={(e) => {
                e.preventDefault();
                roll(formula, 'Rolagem livre');
              }}
            >
              <TextInput mono aria-label="Fórmula livre" value={formula} onChange={(e) => setFormula(e.target.value)} placeholder="1d20 + atributos.for" />
              <Button type="submit" size="sm" variant="primary">
                Rolar
              </Button>
            </form>
            <p className={uiStyles.muted}>Fórmulas podem usar valores da ficha: atributos.for, defesa, pericias.luta…</p>
            <ol className={s.rollList}>
              {rolls.map((r) => (
                <li key={r.id} className={s.rollItem}>
                  <span className={s.rollLabel}>{r.label}</span>
                  <span className={s.rollTotal}>{r.total}</span>
                  <span className={s.rollDetail}>
                    {r.formula}
                    {r.dice.map((d) => (
                      <span key={d.text + d.rolls.join()}>
                        {' '}
                        {d.text}: [{d.rolls.map((v, k) => (
                          <span key={k} className={cx(!d.kept.includes(v) && s.dropped)}>
                            {k > 0 ? ', ' : ''}
                            {v}
                          </span>
                        ))}]
                      </span>
                    ))}
                    {r.modifier ? ` ${signed(r.modifier)}` : ''}
                  </span>
                </li>
              ))}
            </ol>
            {!rolls.length && <p className={uiStyles.muted}>Clique em atributos, perícias ou ataques para rolar. Todas as rolagens ficam no histórico.</p>}
          </aside>
        )}
      </div>

      </div>
      </div>

      <HistoryDialog open={dialog === 'history'} onClose={() => setDialog(null)} character={c} />
      <AdjustmentsDialog open={dialog === 'adjust'} onClose={() => setDialog(null)} {...props} />
      {adapter.character?.creator === 'daggerheart' ? (
        <DhLevelUpDialog open={dialog === 'level'} onClose={() => setDialog(null)} {...props} />
      ) : (
        <LevelUpDialog open={dialog === 'level'} onClose={() => setDialog(null)} {...props} />
      )}
    </div>
  );
}
