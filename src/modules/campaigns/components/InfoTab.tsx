import { useState } from 'react';
import type { InfoItem } from '@/core/campaigns/types';
import { Button, Checkbox, Field, MarkdownField, TextInput, uiStyles } from '@/shared/components/uiAll';
import { CommitInput } from '@/modules/characters/components/Commit';
import { createId } from '@/shared/utilities/ids';
import type { CampaignCtx } from '../useCampaign';
import s from '../campaigns.module.css';

export function InfoTab({ campaign: c, update }: CampaignCtx) {
  const [title, setTitle] = useState('');
  const patch = (id: string, p: Partial<InfoItem>, summary: string) => update({ info: c.info.map((i) => (i.id === id ? { ...i, ...p } : i)) }, summary);
  const sorted = [...c.info].sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const move = (id: string, dir: -1 | 1) => {
    const i = c.info.findIndex((x) => x.id === id);
    const j = i + dir;
    if (j < 0 || j >= c.info.length) return;
    const next = [...c.info];
    [next[i], next[j]] = [next[j]!, next[i]!];
    void update({ info: next }, 'Informações reordenadas');
  };
  return (
    <div className={uiStyles.stack}>
      <p className={uiStyles.muted}>Fatos que a mesa precisa lembrar: combinados, segredos do mestre, cronologia, facções… Itens fixados aparecem na visão geral.</p>
      <form
        className={s.inlineForm}
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          void update({ info: [...c.info, { id: createId(), title: title.trim(), content: '', pinned: false }] }, `Informação "${title.trim()}" adicionada`);
          setTitle('');
        }}
      >
        <Field label="Nova informação" htmlFor="inf-title">
          <TextInput id="inf-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Título" />
        </Field>
        <Button type="submit" variant="primary" icon="plus" disabled={!title.trim()}>
          Adicionar
        </Button>
      </form>
      {!c.info.length && <p className={uiStyles.muted}>Nenhuma informação registrada.</p>}
      {sorted.map((i) => (
        <section key={i.id} className={s.panel}>
          <div className={s.panelTitle}>
            <CommitInput aria-label="Título da informação" value={i.title} onCommit={(v) => v.trim() && patch(i.id, { title: v.trim() }, 'Informação renomeada')} />
            <span className={s.actions}>
              <Checkbox label="Fixar" checked={i.pinned} onChange={(e) => patch(i.id, { pinned: e.target.checked }, `${i.title}: ${e.target.checked ? 'fixada' : 'desafixada'}`)} />
              <Button size="sm" variant="ghost" icon="chevronUp" iconOnly onClick={() => move(i.id, -1)}>
                Mover para cima
              </Button>
              <Button size="sm" variant="ghost" icon="chevronDown" iconOnly onClick={() => move(i.id, 1)}>
                Mover para baixo
              </Button>
              <Button size="sm" variant="danger" icon="trash" iconOnly onClick={() => update({ info: c.info.filter((x) => x.id !== i.id) }, `Informação "${i.title}" removida`)}>
                Remover {i.title}
              </Button>
            </span>
          </div>
          <MarkdownField label="Conteúdo" rows={6} value={i.content} onCommit={(v) => patch(i.id, { content: v }, `${i.title}: conteúdo editado`)} startInPreview />
        </section>
      ))}
    </div>
  );
}
