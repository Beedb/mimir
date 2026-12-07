// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from '../helpers';
import { getDb } from '@/core/database/db';
import { newCharacter, saveCharacter, getCharacter } from '@/core/characters/repository';
import {
  campaignHistory,
  deleteCampaign,
  exportCampaign,
  getCampaign,
  importCampaign,
  linkCharacter,
  listSessions,
  newCampaign,
  newSession,
  newThread,
  normalizeLayout,
  saveCampaign,
  saveSession,
  transferCharacter,
  unlinkCharacter,
} from '@/core/campaigns/repository';
import { copyNpc, deleteNpc, exportNpcs, importNpcs, listNpcs, newNpc, resolveNpc, saveNpc, unlinkNpc, contentToNpc } from '@/core/npcs/repository';
import { newPrep, savePrep, listPreps, newList, saveList, listLists, exportLists, importLists, saveGenerated, listGenerated } from '@/core/gm/repository';
import { analyzeTable, rollTable, expandDiceText } from '@/core/gm/tables';
import { expandTemplate, missingLists, parseListText, weightedPick, filterContents } from '@/core/gm/random';
import { chance, distribution } from '@/core/gm/calculators';
import { fixedRoller, seededRoller } from '@/core/rules-engine';
import { undo, listHistory } from '@/core/history/history';
import type { CharacterRecord } from '@/core/characters/types';
import type { ResolvedContent } from '@/core/packages/repository';
import type { RandomListRecord } from '@/core/gm/types';

beforeEach(async () => {
  await freshDb();
});

async function makeCampaign(name = 'Campanha de Teste') {
  return saveCampaign(
    newCampaign('tormenta20', {
      name,
      participants: [
        { id: 'p1', name: 'Mestre Teste', role: 'mestre', active: true },
        { id: 'p2', name: 'Jogadora Teste', role: 'jogador', active: true },
      ],
    }),
    'Criada',
    'criar',
  );
}

async function makeCharacter(name = 'Herói Teste'): Promise<CharacterRecord> {
  return saveCharacter(
    newCharacter('tormenta20', { name, inventory: [{ id: 'i1', name: 'Corda', kind: 'item', qty: 1, slots: 1, equipped: false }], money: 50, story: 'História', notes: 'Notas' }),
    'Criado',
    'criar',
  );
}

describe('campanhas', () => {
  it('cria, personaliza a estrutura, registra sessões e registros com histórico', async () => {
    const c = await makeCampaign();
    expect(c.layout.tabs.length).toBeGreaterThan(5);
    const custom = normalizeLayout({ tabs: [{ id: 'notas' }, { id: 'visao', hidden: true }, { id: 'xyz' as never }] });
    expect(custom.tabs[0]!.id).toBe('notas');
    expect(custom.tabs.find((t) => t.id === 'visao')!.hidden).toBeUndefined();

    const s1 = await saveSession(await newSession(c), 'Sessão criada', 'criar');
    expect(s1.number).toBe(1);
    expect(s1.participantIds).toEqual(['p1', 'p2']);
    const s2 = await saveSession(await newSession(c, { title: 'O resgate' }), 'Sessão criada', 'criar');
    expect(s2.number).toBe(2);
    expect((await listSessions(c.id)).map((s) => s.title)).toEqual(['Sessão 1', 'O resgate']);

    const thread = newThread({ kind: 'pista', title: 'Marca no altar', sessionIds: [s1.id] });
    const withThread = await saveCampaign({ ...c, threads: [thread] }, 'Pista registrada');
    expect(withThread.threads[0]!.status).toBe('aberta');

    const hist = await campaignHistory(c.id);
    expect(hist.map((h) => h.summary)).toEqual(expect.arrayContaining(['Criada', 'Pista registrada', 'Sessão criada']));
    await undo(hist.find((h) => h.summary === 'Pista registrada')!.id);
    expect((await getCampaign(c.id))!.threads).toEqual([]);
  });

  it('vincula personagens, registra trajetória e transfere por cópia seletiva sem alterar a origem', async () => {
    const a = await makeCampaign('Campanha A');
    const b = await makeCampaign('Campanha B');
    const hero = await makeCharacter();
    const linked = await linkCharacter(a, hero.id, 'p2');
    expect(linked.trajectories).toEqual([expect.objectContaining({ characterId: hero.id, status: 'ativo', participantId: 'p2' })]);
    expect((await getCharacter(hero.id))!.campaignId).toBe(a.id);
    await expect(linkCharacter(b, hero.id)).rejects.toThrow(/já está na campanha/);

    const before = await getCharacter(hero.id);
    const { character, campaign } = await transferCharacter(before!, (await getCampaign(b.id))!, ['construcao', 'historia']);
    expect(character.campaignId).toBe(b.id);
    expect(character.id).not.toBe(hero.id);
    expect(character.inventory).toEqual([]);
    expect(character.money).toBe(0);
    expect(character.story).toBe('História');
    expect(campaign.trajectories[0]!.copiedFrom).toEqual({ campaignId: a.id, characterId: hero.id });
    const after = await getCharacter(hero.id);
    expect(after!.rev).toBe(before!.rev);
    expect(after!.campaignId).toBe(a.id);

    const total = await transferCharacter(after!, (await getCampaign(b.id))!, 'total', { name: 'Herói (B)' });
    expect(total.character.inventory).toHaveLength(1);
    expect(total.character.money).toBe(50);

    const out = await unlinkCharacter((await getCampaign(a.id))!, hero.id);
    expect(out.trajectories[0]!.status).toBe('saiu');
    expect((await getCharacter(hero.id))!.campaignId).toBeUndefined();
  });

  it('exporta e importa como nova campanha (novos ids, referências reescritas) e exclui preservando fichas', async () => {
    const c = await makeCampaign();
    const hero = await makeCharacter();
    const linked = await linkCharacter(c, hero.id);
    const npc = await saveNpc(newNpc('tormenta20', 'npc', { name: 'Taverneira', campaignId: c.id }), 'NPC criado');
    const s = await saveSession(await newSession(linked, { npcIds: [npc.id] }), 'Sessão');
    await savePrep(newPrep({ title: 'Prep', campaignId: c.id, sessionId: s.id, npcIds: [npc.id] }), 'Prep');

    const file = JSON.parse(JSON.stringify(await exportCampaign(c.id)));
    const imported = await importCampaign(file);
    expect(imported.id).not.toBe(c.id);
    const [is] = await listSessions(imported.id);
    expect(is!.id).not.toBe(s.id);
    const inpcs = await listNpcs({ campaignId: imported.id });
    expect(is!.npcIds).toEqual([inpcs[0]!.id]);
    expect(imported.trajectories[0]!.characterId).not.toBe(hero.id);
    expect((await getCharacter(imported.trajectories[0]!.characterId))!.campaignId).toBe(imported.id);
    const [ip] = await listPreps(imported.id);
    expect(ip!.sessionId).toBe(is!.id);
    await expect(importCampaign({ format: 'outro' })).rejects.toThrow(/inválido/);

    await deleteCampaign(c);
    expect(await getCampaign(c.id)).toBeUndefined();
    expect(await listSessions(c.id)).toEqual([]);
    expect((await getCharacter(hero.id))!.campaignId).toBeUndefined();
    expect((await listNpcs({ campaignId: null })).map((n) => n.name)).toContain('Taverneira');
  });
});

describe('NPCs e inimigos', () => {
  const content = {
    uid: 'pkg:lobo-teste',
    system: 'tormenta20',
    type: 'ameaca',
    title: 'Lobo Teste',
    category: 'criaturas',
    data: { id: 'lobo-teste', type: 'ameaca', title: 'Lobo Teste', category: 'criaturas', summary: 'Criatura fictícia.', tags: ['Teste'], sections: [{ id: 'descricao', title: 'Descrição', content: 'Texto fictício.' }], mechanics: { fields: { nd: '1', pv: 10, defesa: 12 } } },
  } as unknown as ResolvedContent;

  it('copia, vincula, desvincula, compartilha e protege vínculos', async () => {
    const orig = await saveNpc(newNpc('tormenta20', 'inimigo', { name: 'Chefe Teste', mode: 'avancada', stats: { pv: 30 }, notes: 'segredo' }), 'Criado');
    const copy = await copyNpc(orig, { mode: 'copia', campaignId: 'c1' });
    expect(copy.stats).toEqual({ pv: 30 });
    expect(copy.copiedFrom?.id).toBe(orig.id);
    expect(copy.notes).toBe('');
    const link = await copyNpc(orig, { mode: 'vinculo' });
    expect(link.linkedTo).toEqual({ type: 'npc', id: orig.id });
    await saveNpc({ ...orig, stats: { pv: 40 } }, 'Editado');
    const resolved = await resolveNpc(link, async () => undefined, []);
    expect(resolved.npc.stats).toEqual({ pv: 40 });
    await expect(deleteNpc(orig)).rejects.toThrow(/vínculo/);
    const unl = await unlinkNpc(link, resolved.npc);
    expect(unl.linkedTo).toBeUndefined();
    expect(unl.stats).toEqual({ pv: 40 });
    await deleteNpc(orig);

    const fromContent = contentToNpc(content, { kind: 'inimigo', statKeys: ['nd', 'pv', 'defesa', 'ataques'] });
    expect(fromContent.stats).toEqual({ nd: '1', pv: 10, defesa: 12 });
    expect(fromContent.mode).toBe('avancada');
    expect(fromContent.description).toContain('Texto fictício.');

    const shared = JSON.parse(JSON.stringify(exportNpcs([copy])));
    const [imp] = await importNpcs(shared);
    expect(imp!.id).not.toBe(copy.id);
    expect(imp!.campaignId).toBeUndefined();
    await expect(importNpcs({ format: 'mimir.npc', formatVersion: 1, npcs: [{ name: '' }] })).rejects.toThrow(/inválido/);
  });
});

describe('ferramentas do mestre', () => {
  it('analisa e rola tabelas de pacote (faixas, grupos, listas em duas colunas, dados no resultado)', () => {
    const simple = analyzeTable({ id: 't1', title: 'Tabela T1', columns: ['d%', 'Item', 'Preço'], rows: [{ cells: ['01-50', 'Corda', 'T$ 1'] }, { cells: ['51-00', 'Tocha', 'T$ 2'] }] })!;
    expect(simple.subtables).toHaveLength(1);
    expect(rollTable(simple, simple.subtables[0]!.id, '', fixedRoller([73])).cells.map((c) => c.value)).toEqual(['Tocha', 'T$ 2']);
    expect(rollTable(simple, simple.subtables[0]!.id, '', fixedRoller([100])).cells[0]!.value).toBe('Tocha');

    const grouped = analyzeTable({
      id: 't2',
      title: 'Tabela T2',
      columns: ['Nível', 'd%', 'Dinheiro', 'd%', 'Itens'],
      rows: [
        { cells: ['1', '01-60', '—', '01-80', '—'] },
        { cells: ['', '61-100', '2d6x10 moedas', '81-100', 'Item comum'] },
        { cells: ['2', '01-100', '1d4x1.000 moedas', '01-100', 'Item raro'] },
      ],
    })!;
    expect(grouped.groupHeader).toBe('Nível');
    expect(grouped.groups).toEqual(['1', '2']);
    expect(grouped.subtables.map((s) => s.label)).toEqual(['Dinheiro', 'Itens']);
    const r = rollTable(grouped, 'c1', '1', fixedRoller([90, 3, 4]));
    expect(r.cells[0]!.value).toBe('2d6x10 moedas');
    expect(r.cells[0]!.expansions[0]!.value).toBe(70);
    expect(rollTable(grouped, 'c3', '2', fixedRoller([5])).cells[0]!.value).toBe('Item raro');

    const twoCol = analyzeTable({ id: 't3', title: 'T3', columns: ['Lista', 'Coluna 2', 'Coluna 3', 'Coluna 4'], rows: [{ cells: ['d6', 'Arma', 'd6', 'Arma'] }, { cells: ['1-3', 'Adaga', '4-5', 'Lança'] }, { cells: ['', '', '6', 'Maça'] }] })!;
    expect(twoCol.subtables).toHaveLength(1);
    expect(rollTable(twoCol, twoCol.subtables[0]!.id, '', fixedRoller([6])).cells[0]!.value).toBe('Maça');

    const ranges = analyzeTable({ id: 't4', title: 'T4', columns: ['Menor', 'Maior', 'Valor'], rows: [{ cells: ['01-50', '—', 'Pouco'] }, { cells: ['51-90', '01-60', 'Muito'] }, { cells: ['91-100', '61-100', 'Tudo'] }] })!;
    expect(ranges.subtables.map((s) => s.label)).toEqual(['Menor', 'Maior']);
    expect(analyzeTable({ id: 't5', title: 'T5', columns: ['Nível', 'PV'], rows: [{ cells: ['1', '10'] }, { cells: ['2', '20'] }] })).toBeNull();
    expect(expandDiceText('+1d6 de dano')).toEqual([]);
  });

  it('sorteia listas com peso, expande modelos e filtra assuntos', () => {
    let n = 0;
    const items = parseListText('Ana\nBruno | 3\n\nCaio | 0', () => `i${n++}`);
    expect(items.map((i) => [i.text, i.weight])).toEqual([['Ana', 1], ['Bruno', 3], ['Caio', 0]]);
    expect(weightedPick(items, 1, { roller: fixedRoller([2]) })[0]!.text).toBe('Bruno');
    expect(weightedPick(items, 5, { unique: true, roller: seededRoller(1) })).toHaveLength(2);
    const lists = [
      { id: 'l1', name: 'Nomes', items: [{ id: 'a', text: 'Ana', weight: 1 }] },
      { id: 'l2', name: 'Lugares', items: [{ id: 'b', text: 'Vila {Nomes}', weight: 1 }] },
    ] as RandomListRecord[];
    const out = expandTemplate('{nomes} foi à {lugares} com {1d1+1} amigos', lists, fixedRoller([1]));
    expect(out.text).toBe('Ana foi à Vila Ana com 2 amigos');
    expect(missingLists('{Nomes} e {Monstros} {2d6}', lists)).toEqual(['Monstros']);
    expect(() => expandTemplate('{Monstros}', lists)).toThrow(/não encontrada/);
    const contents = [
      { uid: 'a', type: 'item-magico', category: 'x', title: 'Anel', data: { tags: [], mechanics: { fields: { tipoItem: 'Acessório', categoriaMagica: 'Menor' } } } },
      { uid: 'b', type: 'item-magico', category: 'x', title: 'Espada', data: { tags: [], mechanics: { fields: { tipoItem: 'Arma específica' } } } },
    ] as unknown as ResolvedContent[];
    expect(filterContents(contents, { types: ['item-magico'], fields: { tipoItem: 'acessorio' } }).map((c) => c.uid)).toEqual(['a']);
  });

  it('calcula distribuições exatas e chances', () => {
    const d = distribution('2d6');
    expect(d.exact).toBe(true);
    expect(d.min).toBe(2);
    expect(d.max).toBe(12);
    expect(d.mean).toBeCloseTo(7);
    expect(d.probs.get(7)).toBeCloseTo(6 / 36);
    expect(chance(distribution('1d20+5'), 15)).toBeCloseTo(0.55);
    expect(chance(distribution('4d6kh3'), 18)).toBeCloseTo(21 / 1296);
  });

  it('grava preparações, listas (com compartilhamento) e resultados salvos', async () => {
    const p = await savePrep(newPrep({ title: 'Sessão 3', agenda: [{ id: 'a', text: 'Abrir com a tempestade', done: false }] }), 'Criada', 'criar');
    expect((await listPreps())[0]!.id).toBe(p.id);
    const l = await saveList(newList('nomes', { name: 'Nomes de teste', items: [{ id: 'x', text: 'Ana', weight: 1 }] }), 'Lista criada');
    const shared = JSON.parse(JSON.stringify(exportLists([l])));
    await importLists(shared);
    expect((await listLists()).length).toBe(2);
    await saveGenerated({ kind: 'lista', title: 'Nome sorteado', text: 'Ana', source: 'Nomes de teste', tags: [] });
    expect((await listGenerated())[0]!.title).toBe('Nome sorteado');
    expect((await listHistory()).length).toBeGreaterThan(3);
    expect(await getDb().randomLists.count()).toBe(2);
  });
});
