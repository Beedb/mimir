// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from '../helpers';
import { characterTestPackage } from '../fixtures/character-package';
import { zPackage } from '@/core/packages/schema';
import { installPackage } from '@/core/packages/repository';
import { validatePackage } from '@/core/packages/validate';
import { findContent, loadSystemRules, type SystemRules } from '@/core/characters/systemRules';
import {
  deleteCharacter,
  duplicateCharacter,
  exportCharacter,
  getCharacter,
  importCharacter,
  logRoll,
  newCharacter,
  parseCharacterFile,
  saveCharacter,
} from '@/core/characters/repository';
import { layoutFor, normalizeLayout } from '@/core/characters/layout';
import { listHistory, undo } from '@/core/history/history';
import { fixedRoller, rollFormula, validateExpression } from '@/core/rules-engine';
import { tormenta20 } from '@/systems/tormenta20/adapter';
import { addDice, averageDice, formatCritical, parseCritical, parseEnhancements, parseRaceBonuses, stepDamage, unmetPrerequisites } from '@/systems/tormenta20/character';
import type { CharacterRecord } from '@/core/characters/types';
import { finalSpellCost } from '@/systems/spellCost';
import { damageTaken } from '@/systems/damage';

const support = tormenta20.character!;
let rules: SystemRules;

async function setup() {
  await installPackage(zPackage.parse(characterTestPackage()));
  rules = await loadSystemRules('tormenta20');
}

function build(patch: Partial<CharacterRecord> = {}): CharacterRecord {
  const race = findContent(rules, 'teste-fichas:povo-teste')!;
  const cls = findContent(rules, 'teste-fichas:guardiao')!;
  return {
    ...newCharacter('tormenta20', {
      name: 'Herói de Teste',
      race: { uid: race.uid, name: race.title },
      classes: [{ uid: cls.uid, name: cls.title, levels: 1 }],
      baseAttributes: { for: 2, des: 1, con: 2, int: 0, sab: 0, car: 0 },
      attributeBonuses: { for: 1, con: 1, car: -1 },
      attributeMethod: 'pontos',
      skills: { briga: { trained: true }, resistencia: { trained: true } },
      ...patch,
    }),
    createdAt: '',
    updatedAt: '',
    rev: 0,
  } as CharacterRecord;
}

beforeEach(async () => {
  await freshDb();
  await setup();
});

describe('pacote fictício de fichas', () => {
  it('é um pacote válido', async () => {
    const res = validatePackage(characterTestPackage());
    expect(res.ok).toBe(true);
  });
});

describe('leitura de campos do T20', () => {
  it('interpreta bônus de raça fixos, livres e variantes', () => {
    const attrs = tormenta20.attributes;
    expect(parseRaceBonuses(attrs, 'Constituição +2, Sabedoria +1, Destreza –1')).toEqual({ fixed: { con: 2, sab: 1, des: -1 }, free: undefined });
    const livre = parseRaceBonuses(attrs, '+1 em Três Atributos Diferentes (exceto Carisma), Carisma –1');
    expect(livre.free).toEqual({ count: 3, amount: 1, exclude: ['car'] });
    expect(livre.fixed).toEqual({ car: -1 });
    const variantes = parseRaceBonuses(attrs, 'Sabedoria +2, Carisma +1 (Luz); Destreza +2, Inteligência +1 (Sombra)');
    expect(variantes.variants?.map((v) => v.label)).toEqual(['Luz', 'Sombra']);
    expect(variantes.variants?.[1]?.fixed).toEqual({ des: 2, int: 1 });
  });

  it('interpreta perícias da classe, compra de pontos, XP, dinheiro e rolagem', () => {
    const cls = findContent(rules, 'teste-fichas:guardiao')!.data;
    expect(support.classSkills(cls, rules)).toEqual({ fixed: ['resistencia'], alternatives: [['briga', 'mira']], choose: 1, options: ['alerta', 'furtividade'] });
    expect(support.pointBuy(rules)).toEqual({ budget: 5, costs: { [-1]: -1, 0: 0, 1: 1, 2: 2, 3: 4 }, min: -1, max: 3 });
    expect(support.xpTable(rules)).toEqual([0, 500, 1500]);
    expect(support.startingMoney(rules, 1)).toBe('2d4');
    expect(support.startingMoney(rules, 2)).toBe('100');
    expect(support.rollToValue!(rules, 5)).toBe(-1);
    expect(support.rollToValue!(rules, 12)).toBe(1);
    expect(support.rollToValue!(rules, 18)).toBe(3);
  });
});

describe('cálculo da ficha', () => {
  it('calcula atributos, recursos, defesa, perícias e carga a partir do pacote', () => {
    const sheet = support.computeSheet(build(), rules);
    expect(Object.fromEntries(sheet.attributes.map((a) => [a.id, a.total]))).toMatchObject({ for: 3, des: 1, con: 3, car: -1 });
    expect(sheet.derived.values.pvMax).toBe(13);
    expect(sheet.derived.values.pmMax).toBe(2);
    expect(sheet.derived.values.defesa).toBe(11);
    expect(sheet.derived.values.deslocamento).toBe(7);
    expect(sheet.resources.find((r) => r.id === 'pv')).toMatchObject({ max: 13, current: 13 });
    const sk = Object.fromEntries(sheet.skills.map((x) => [x.id, x]));
    expect(sk.briga!.total).toBe(5);
    expect(sk.resistencia!.total).toBe(5);
    expect(sk.mira!.total).toBe(1);
    expect(sk.briga!.classSkill).toBe(true);
    expect(sheet.classFeatures.map((f) => f.text)).toEqual(['Guarda firme']);
    expect(sheet.issues).toEqual([]);
    expect(sheet.state).toBe('valid');
  });

  it('aplica equipamento: armadura pesada, penalidade e ataques', () => {
    const lanca = findContent(rules, 'teste-fichas:lanca-teste')!;
    const couraca = findContent(rules, 'teste-fichas:couraca-teste')!;
    const c = build({
      inventory: [
        { id: 'i1', uid: lanca.uid, name: lanca.title, kind: 'arma', qty: 1, slots: 2, equipped: true, fields: { ...lanca.data.mechanics!.fields!, tags: lanca.data.tags! } },
        { id: 'i2', uid: couraca.uid, name: couraca.title, kind: 'armadura', qty: 1, slots: 4, equipped: true, fields: couraca.data.mechanics!.fields! },
      ],
    });
    const sheet = support.computeSheet(c, rules);
    expect(sheet.derived.values.defesa).toBe(15); // 10 + 0 (pesada ignora Des) + 5
    expect(sheet.skills.find((x) => x.id === 'furtividade')!.total).toBe(-1);
    expect(sheet.attacks).toEqual([
      expect.objectContaining({ name: 'Lança Teste', attack: 5, damage: '1d8+3', critical: 'x3' }),
      expect.objectContaining({ name: 'Soco Teste', attack: 5, damage: '1d3+3', critical: 'x2' }),
    ]);
    expect(sheet.load).toEqual({ used: 6, max: 16 });
    // Sem proficiência em armaduras pesadas: aviso, liberável como exceção.
    const issue = sheet.issues.find((i) => i.id === 'proficiencia:i2');
    expect(issue?.state).toBe('warning');
    const waived = support.computeSheet({ ...c, exceptions: ['proficiencia:i2'] }, rules);
    expect(waived.issues.find((i) => i.id === 'proficiencia:i2')?.waived).toBe(true);
  });

  it('multiclasse e nível: PV subsequentes, PM e metade do nível', () => {
    const c = build({ classes: [{ uid: 'teste-fichas:guardiao', name: 'Guardião', levels: 2 }], level: 2 });
    const sheet = support.computeSheet(c, rules);
    expect(sheet.derived.values.pvMax).toBe(13 + 6);
    expect(sheet.derived.values.pmMax).toBe(4);
    expect(sheet.skills.find((x) => x.id === 'briga')!.total).toBe(6);
    expect(sheet.classFeatures).toHaveLength(2);
  });

  it('modificadores, valores manuais e magias', () => {
    const c = build({
      modifiers: [
        { id: 'm1', target: 'defesa', op: 'add', value: '2', source: 'Anel' },
        { id: 'm2', target: 'pericias.alerta', op: 'add', value: 'atributos.con', source: 'Bênção' },
      ],
      overrides: { deslocamento: 12 },
      spells: [{ id: 's1', uid: 'teste-fichas:faisca-teste', name: 'Faísca Teste' }],
    });
    const sheet = support.computeSheet(c, rules);
    expect(sheet.derived.values.defesa).toBe(13);
    expect(sheet.derived.breakdown.defesa!.modifiers).toEqual([{ source: 'Anel', op: 'add', value: 2 }]);
    expect(sheet.skills.find((x) => x.id === 'alerta')!.total).toBe(3);
    expect(sheet.derived.values.deslocamento).toBe(12);
    expect(sheet.derived.breakdown.deslocamento!.overridden).toBe(true);
    expect(sheet.spells).toEqual([expect.objectContaining({ name: 'Faísca Teste', circle: 2, cost: 4 })]);
  });

  it('sinaliza compra de pontos acima do limite e construção incompleta', () => {
    const sheet = support.computeSheet(build({ baseAttributes: { for: 3, des: 3, con: 0, int: 0, sab: 0, car: 0 }, race: undefined }), rules);
    expect(sheet.state).toBe('invalid');
    expect(sheet.issues.map((i) => i.id)).toEqual(expect.arrayContaining(['pontos-atributos', 'sem-raca']));
  });

  it('rolagens usam os valores da ficha', () => {
    const sheet = support.computeSheet(build(), rules);
    const r = rollFormula('1d20 + pericias.briga', { ctx: sheet.context, roller: fixedRoller([10]) });
    expect(r.total).toBe(15);
  });
});

describe('repositório de personagens', () => {
  it('salva com histórico, desfaz, duplica, exporta e importa', async () => {
    const saved = await saveCharacter(build(), 'Criado', 'criar');
    expect(saved.rev).toBe(1);
    const edited = await saveCharacter({ ...saved, name: 'Novo Nome' }, 'Renomeado');
    expect(edited.rev).toBe(2);
    const hist = await listHistory({ entityType: 'characters', entityId: saved.id });
    expect(hist.map((h) => h.summary)).toEqual(['Renomeado', 'Criado']);
    await undo(hist[0]!.id);
    expect((await getCharacter(saved.id))!.name).toBe('Herói de Teste');

    const tpl = await duplicateCharacter((await getCharacter(saved.id))!, { kind: 'template', name: 'Modelo' });
    expect(tpl.kind).toBe('template');
    expect(tpl.id).not.toBe(saved.id);

    const file = JSON.parse(JSON.stringify(exportCharacter((await getCharacter(saved.id))!)));
    const imported = await importCharacter(file);
    expect(imported.id).not.toBe(saved.id);
    expect(imported.name).toBe('Herói de Teste');
    expect(imported.skills.briga).toEqual({ trained: true });

    expect(() => parseCharacterFile({ format: 'outro', character: {} })).toThrow(/inválido/);
    expect(() => parseCharacterFile({ ...file, character: { ...file.character, portrait: 'javascript:alert(1)' } })).toThrow();

    await logRoll(imported, rollFormula('1d20', { roller: fixedRoller([7]), label: 'Teste' }));
    const rolls = (await listHistory({ entityType: 'characters', entityId: imported.id })).filter((h) => h.action === 'rolagem');
    expect(rolls[0]!.summary).toContain('Teste: 7');
    expect(rolls[0]!.undoable).toBe(false);

    await deleteCharacter(imported);
    expect(await getCharacter(imported.id)).toBeUndefined();
  });

  it('layout: modelos visuais e normalização', () => {
    const blocks = tormenta20.sheetBlocks;
    const combat = layoutFor('combate', blocks);
    expect(combat.blocks[0]!.id).toBe('combate');
    expect(combat.blocks.find((b) => b.id === 'historia')!.hidden).toBe(true);
    const partial = normalizeLayout({ template: 'personalizado', blocks: [{ id: 'notas-inexistente', size: 3 }, { id: 'pericias', size: 6 }] }, blocks);
    expect(partial.blocks[0]).toEqual({ id: 'pericias', size: 6 });
    expect(partial.blocks).toHaveLength(blocks.length);
  });
});

describe('progressão do Tormenta20 (dados fictícios)', () => {
  it('lê aprimoramentos de magia com custo', () => {
    expect(parseEnhancements('- **+1 PM:** mais alvos.\n- **+2 PM:** mais dano.\n- texto solto')).toEqual([
      { cost: 1, text: 'mais alvos.' },
      { cost: 2, text: 'mais dano.' },
    ]);
    const sheet = support.computeSheet(build({ spells: [{ id: 's', uid: 'teste-fichas:faisca-teste', name: 'Faísca Teste' }] }), rules);
    expect(sheet.spells[0]!.enhancements).toEqual([
      { cost: 1, text: 'aumenta o alcance de teste.' },
      { cost: 3, text: 'muda o alvo de teste.' },
    ]);
  });

  it('verifica pré-requisitos escritos em texto', () => {
    const ctx = {
      attributes: { for: 2, des: 1 },
      attrs: tormenta20.attributes,
      level: 5,
      classLevels: { guardiao: 5 },
      trained: new Set(['luta']),
      abilities: new Set(['base teste']),
      knownAbility: (n: string) => ['Base Teste', 'Outro Poder'].includes(n),
    };
    expect(unmetPrerequisites('For 2, treinado em Luta, Base Teste, 5º nível de personagem', ctx)).toEqual([]);
    expect(unmetPrerequisites('Des 2, treinado em Pontaria ou Luta, Outro Poder, 6º nível de guardião, algo não verificável', ctx)).toEqual([
      'Des 2',
      'Outro Poder',
      '6º nível de guardião',
    ]);
    const golpe = findContent(rules, 'teste-fichas:golpe-teste')!;
    const sheet = support.computeSheet(build({ abilities: [{ id: 'g', uid: golpe.uid, name: golpe.title }] }), rules);
    expect(sheet.issues.find((i) => i.id === 'pre-requisito:g')?.message).toContain('For 4; Base Teste');
  });
});

describe('efeitos de poderes (dados fictícios)', () => {
  it('aplica modificadores do poder, com condição e escala por poderes da Tormenta', () => {
    const ref = (id: string) => {
      const rc = findContent(rules, `teste-fichas:${id}`)!;
      return { id, uid: rc.uid, name: rc.title };
    };
    const base = support.computeSheet(build(), rules);
    const one = support.computeSheet(build({ abilities: [ref('casca-teste')] }), rules);
    expect(one.derived.values.defesa).toBe(base.derived.values.defesa! + 1);
    expect(one.skills.find((s) => s.id === 'briga')!.total).toBe(base.skills.find((s) => s.id === 'briga')!.total);
    const three = support.computeSheet(build({ abilities: [ref('casca-teste'), ref('espinho-teste'), ref('olho-teste')] }), rules);
    expect(three.derived.values.defesa).toBe(base.derived.values.defesa! + 2);
  });

  it('a tabela de efeitos só usa alvos conhecidos', async () => {
    // @ts-expect-error módulo .mjs de script, sem tipos
    const { EFEITOS, SITUACOES, USOS } = await import('../../scripts/lib/t20-efeitos.mjs');
    for (const u of Object.values(USOS as Record<string, string[]>).flat()) {
      const [key = '', , cost = '', , max = '1', roll = '', cond = ''] = u.split('|');
      expect(key, u).toMatch(/^[a-zA-Z]+$/);
      for (const ex of [cost, max, cond, ...[...roll.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!)].filter(Boolean)) expect(validateExpression(ex), ex).toBeNull();
    }
    const skills = new Set(['acrobacia', 'adestramento', 'atletismo', 'atuacao', 'cavalgar', 'conhecimento', 'cura', 'diplomacia', 'enganacao', 'fortitude', 'furtividade', 'guerra', 'iniciativa', 'intimidacao', 'intuicao', 'investigacao', 'jogatina', 'ladinagem', 'luta', 'misticismo', 'nobreza', 'oficio', 'percepcao', 'pilotagem', 'pontaria', 'reflexos', 'religiao', 'sobrevivencia', 'vontade']);
    const derived = new Set([...tormenta20.derivedKeys.map((k) => k.key), 'dano', 'ataque']);
    type M = { target: string; value: string; condition?: string };
    const all = [...(Object.values(EFEITOS) as M[][]), ...(Object.values(SITUACOES) as { situacoes: string[]; modifiers: M[] }[]).map((s) => s.modifiers)];
    for (const s of Object.values(SITUACOES) as { situacoes: string[] }[]) for (const d of s.situacoes) expect(d.split('|')[0], d).toMatch(/^[a-zA-Z]+$/);
    for (const mods of all) {
      for (const m of mods) {
        const ok =
          m.target === 'pericias.*' ||
          /^dano\.d\d+$/.test(m.target) ||
          ['dano.passo', 'dano.dados', 'critico.margem', 'critico.multiplicador', 'cdMagia', 'cdVeneno'].includes(m.target) ||
          /^cdMagia\.[a-z]+$/.test(m.target) ||
          /^custoMagia(\.[a-z]+)?$/.test(m.target) ||
          m.target === 'manobra' || m.target === 'magia.danoPorDado' || m.target === 'evasao' ||
          /^deslocamentos\.(voo|natacao|escalada|pairar)$/.test(m.target) ||
          /^atributos\.(for|des|con|int|sab|car)$/.test(m.target) ||
          /^resistencias\.[a-zA-Z]+$/.test(m.target) || (m.target.startsWith('pericias.') ? skills.has(m.target.slice(9)) : derived.has(m.target));
        expect(ok, m.target).toBe(true);
        expect(validateExpression(m.value), m.value).toBeNull();
        if (m.condition) expect(validateExpression(m.condition)).toBeNull();
      }
    }
  });
});

describe('escolhas de raça e origem (dados fictícios)', () => {
  it('aplica a variante da raça e conta perícias escolhidas como poderes da Tormenta', () => {
    const dual = findContent(rules, 'teste-fichas:povo-dual')!;
    const choice = support.raceSkillChoice!(dual.data)!;
    expect(choice).toEqual({ count: 2, amount: 2, source: 'Marca (Povo Dual)' });
    const casca = findContent(rules, 'teste-fichas:casca-teste')!;
    const mk = (variant: number, picks: string[]) =>
      support.computeSheet(
        build({
          race: { uid: dual.uid, name: dual.title },
          raceVariant: variant,
          abilities: [{ id: 'c', uid: casca.uid, name: casca.title }],
          modifiers: picks.map((id) => ({ id, target: `pericias.${id}`, op: 'add' as const, value: '2', source: choice.source })),
        }),
        rules,
      );
    const a = mk(0, []);
    const b = mk(1, []);
    expect(a.skills.find((s) => s.id === 'mira')!.total - b.skills.find((s) => s.id === 'mira')!.total).toBe(2);
    expect(b.skills.find((s) => s.id === 'briga')!.total - a.skills.find((s) => s.id === 'briga')!.total).toBe(2);
    // 1 poder da Tormenta + 2 bônus escolhidos = 3 → Casca dá +2 na Defesa.
    expect(mk(0, ['mira', 'resistencia']).derived.values.defesa! - a.derived.values.defesa!).toBe(1);
  });

  it('lê os benefícios da origem', () => {
    const o = findContent(rules, 'teste-fichas:andarilho')!;
    expect(support.originInfo(o.data)).toMatchObject({ skills: ['Briga'], powers: ['Base Teste', 'Truque Próprio'], ownPower: 'base-teste' });
  });
});

describe('situações ligáveis (dados fictícios)', () => {
  it('liga a situação, respeita a intensidade e o corpo a corpo', () => {
    const f = findContent(rules, 'teste-fichas:furor-teste')!;
    const lanca = findContent(rules, 'teste-fichas:lanca-teste')!;
    const inventory = [{ id: 'i1', uid: lanca.uid, name: lanca.title, kind: 'arma', qty: 1, slots: 2, equipped: true, fields: { ...lanca.data.mechanics!.fields!, tags: lanca.data.tags! } }];
    const ab = [{ id: 'f', uid: f.uid, name: f.title }];
    const off = support.computeSheet(build({ abilities: ab, inventory }), rules);
    expect(off.situations).toEqual([{ key: 'furor', label: 'Furor', max: 1, value: 0, source: 'Furor Teste' }]);
    const on = support.computeSheet(build({ abilities: ab, inventory, situations: { furor: 5 } }), rules);
    expect(on.situations![0]!.value).toBe(1); // limitado ao máximo
    expect(on.skills.find((s) => s.id === 'briga')!.total).toBe(off.skills.find((s) => s.id === 'briga')!.total + 1);
    expect(on.attacks[0]!.attack).toBe(off.attacks[0]!.attack + 2); // +1 do Furor e +1 de Briga (pericias.*)
    expect(on.attacks[0]!.damage).toBe('1d8+1d6+3');
  });
});

describe('crítico, passos de dano, CD, resistências e duas armas (dados fictícios)', () => {
  const lancaInv = () => {
    const lanca = findContent(rules, 'teste-fichas:lanca-teste')!;
    return [{ id: 'i1', uid: lanca.uid, name: lanca.title, kind: 'arma', qty: 1, slots: 2, equipped: true, fields: { ...lanca.data.mechanics!.fields!, tags: lanca.data.tags! } }];
  };
  const ref = (id: string) => {
    const x = findContent(rules, `teste-fichas:${id}`)!;
    return { id, uid: x.uid, name: x.title };
  };

  it('lê e escreve o crítico e anda passos na tabela de dano', () => {
    expect(parseCritical('19/x3')).toEqual({ threat: 19, multiplier: 3 });
    expect(parseCritical('x4')).toEqual({ threat: 20, multiplier: 4 });
    expect(parseCritical('18')).toEqual({ threat: 18, multiplier: 2 });
    expect(parseCritical('—')).toBeNull();
    expect([formatCritical(20, 3), formatCritical(19, 2), formatCritical(17, 4)]).toEqual(['x3', '19', '17/x4']);
    const t = rules.tables.find((x) => x.id === 'tabela-3-2-dano-teste')!;
    expect([1, 2, 3, 4, -1].map((n) => stepDamage('1d8', n, t))).toEqual(['1d10', '2d6', '2d8', '2d8', '1d6']);
    expect(stepDamage('2d4', 1, t)).toBe('1d10');
    expect(stepDamage('1d4/1d8', 1, t)).toBe('1d6/1d10');
  });

  it('situação muda margem, multiplicador e passo de dano da arma', () => {
    const ab = [ref('precisao-teste')];
    const off = support.computeSheet(build({ abilities: ab, inventory: lancaInv() }), rules);
    expect(off.attacks[0]).toMatchObject({ critical: 'x3', threat: 20, multiplier: 3, damage: '1d8+3' });
    const on = support.computeSheet(build({ abilities: ab, inventory: lancaInv(), situations: { precisao: 1 } }), rules);
    expect(on.attacks[0]).toMatchObject({ critical: '18/x4', threat: 18, multiplier: 4, damage: '1d10+3' });
    const custom = support.computeSheet(build({ inventory: lancaInv(), modifiers: [{ id: 'm', target: 'dano.passo', op: 'add', value: '2', source: 'Teste' }] }), rules);
    expect(custom.attacks[0]!.damage).toBe('2d6+3');
  });

  it('calcula CD por atributo e das magias, com atributo-chave escolhido', () => {
    const sheet = support.computeSheet(build({ abilities: [ref('coragem-teste')] }), rules);
    expect(sheet.dcs!.attributes.find((a) => a.id === 'for')!.value).toBe(13); // 10 + 0 + For 3
    expect(sheet.dcs!.spells).toEqual([expect.objectContaining({ className: 'Guardião', attribute: 'sab', value: 11, options: ['sab', 'car'] })]);
    const cls = findContent(rules, 'teste-fichas:guardiao')!;
    const car = support.computeSheet(build({ abilities: [ref('coragem-teste')], keyAttributes: { [cls.uid]: 'car' } }), rules);
    expect(car.dcs!.spells[0]).toMatchObject({ attribute: 'car', value: 10 });
    expect(sheet.resistances).toEqual([{ key: 'medo', label: 'Medo', value: 2, sources: ['Coragem Teste'] }]);
    expect(support.computeSheet(build(), rules).resistances).toBeUndefined();
  });

  it('duas armas: –2 no ataque, sem penalidade com os dois poderes', () => {
    const base = support.computeSheet(build({ inventory: lancaInv() }), rules).attacks[0]!.attack;
    const one = support.computeSheet(build({ abilities: [ref('par-teste')], inventory: lancaInv(), situations: { duas: 1 } }), rules);
    expect(one.attacks[0]!.attack).toBe(base - 2);
    const both = support.computeSheet(build({ abilities: [ref('par-teste'), ref('ambi-teste')], inventory: lancaInv(), situations: { duas: 1 } }), rules);
    expect(both.situations!.filter((x) => x.key === 'duas')).toHaveLength(1);
    expect(both.attacks[0]!.attack).toBe(base);
  });
});

describe('desarmado, armas naturais, formas, Golpe Pessoal e CDs (dados fictícios)', () => {
  const inv = (...ids: string[]) =>
    ids.map((id, i) => {
      const x = findContent(rules, `teste-fichas:${id}`)!;
      return { id: `i${i}`, uid: x.uid, name: x.title, kind: 'arma', qty: 1, slots: 1, equipped: true, fields: { ...x.data.mechanics!.fields!, tags: x.data.tags! } };
    });
  const ref = (id: string) => {
    const x = findContent(rules, `teste-fichas:${id}`)!;
    return { id, uid: x.uid, name: x.title };
  };
  const row = (sheet: ReturnType<typeof support.computeSheet>, name: string) => sheet.attacks.find((a) => a.name === name);

  it('soma e conta dados', () => {
    expect(averageDice('2d6+1')).toBe(8);
    expect(averageDice('1d8/1d10')).toBe(10);
    expect(addDice('2d6', 1)).toBe('3d6');
    expect(addDice('1d8/1d10', 1)).toBe('2d8/2d10');
  });

  it('armas naturais escolhem a melhor de mesmo nome e recebem efeitos de arma natural', () => {
    const one = support.computeSheet(build({ abilities: [ref('garra-teste')] }), rules);
    expect(row(one, 'Garra')).toMatchObject({ damage: '1d6+3', critical: '18' });
    expect(row(one, 'Soco Teste')).toMatchObject({ critical: 'x2' });
    const cls = findContent(rules, 'teste-fichas:guardiao')!;
    const three = support.computeSheet(build({ abilities: [ref('garra-teste')], classes: [{ uid: cls.uid, name: cls.title, levels: 3 }] }), rules);
    expect(row(three, 'Garra')!.damage).toBe('1d8+3');
  });

  it('forma: muda atributo, esconde armas e libera o ataque natural', () => {
    const off = support.computeSheet(build({ abilities: [ref('forma-teste')], inventory: inv('lanca-teste') }), rules);
    expect(off.attacks.map((a) => a.name)).toEqual(['Lança Teste', 'Soco Teste']);
    const on = support.computeSheet(build({ abilities: [ref('forma-teste')], inventory: inv('lanca-teste'), situations: { forma: 2 } }), rules);
    expect(on.attributes.find((a) => a.id === 'for')!.total).toBe(7);
    expect(on.attacks.map((a) => a.name)).toEqual(['Soco Teste', 'Presa']);
    expect(row(on, 'Presa')!.damage).toBe('1d10+7');
  });

  it('adaptável, arremesso e modificador que vale só para a própria arma', () => {
    const sheet = support.computeSheet(build({ inventory: inv('katana-teste', 'adaga-teste', 'clava-teste') }), rules);
    expect(row(sheet, 'Katana Teste (uma mão)')!.damage).toBe('1d6+3');
    expect(row(sheet, 'Katana Teste (duas mãos)')!.damage).toBe('1d8+3');
    expect(row(sheet, 'Adaga Teste')).toMatchObject({ attack: 5, damage: '1d4+3' });
    expect(row(sheet, 'Adaga Teste (arremesso)')).toMatchObject({ attack: 1, damage: '1d4+3', range: 'Curto' });
    expect(row(sheet, 'Clava Teste')!.attack).toBe(3);
    expect(row(sheet, 'Katana Teste (uma mão)')!.attack).toBe(5);
  });

  it('Golpe Pessoal: custo mínimo, efeitos só no golpe', () => {
    const base = build({ abilities: [ref('golpe-pessoal-teste')], inventory: inv('lanca-teste') });
    const empty = support.computeSheet(base, rules);
    expect(empty.strikes![0]).toMatchObject({ cost: 1, itemId: 'i0' });
    const sheet = support.computeSheet({ ...base, strikes: { 'golpe-pessoal-teste': { itemId: 'i0', effects: { bruto: 1, certeiro: 2, lento: 1 } } } }, rules);
    const st = sheet.strikes![0]!;
    expect(st.cost).toBe(3);
    expect(st.attack).toMatchObject({ name: 'Golpe Pessoal Teste (Lança Teste)', damage: '2d8+3', critical: '16/x3' });
    expect(row(sheet, 'Lança Teste')).toMatchObject({ damage: '1d8+3', critical: 'x3' });
  });

  it('PM do atributo-chave escolhido (chave.<classe>)', () => {
    const cls = findContent(rules, 'teste-fichas:guardiao')!;
    const base = { abilities: [ref('mana-chave-teste')], baseAttributes: { for: 2, des: 1, con: 2, int: 0, sab: 3, car: 0 } };
    const pm = (patch: Partial<CharacterRecord>) => support.computeSheet(build({ ...base, ...patch }), rules).derived.values.pmMax;
    expect(pm({})).toBe(5); // 2 PM da classe + Sab 3
    expect(pm({ keyAttributes: { [cls.uid]: 'car' } })).toBe(1); // Car –1
  });

  it('custo de magia: reduções não somam, metade arredonda para baixo, mínimo 1 PM', () => {
    const faisca = findContent(rules, 'teste-fichas:faisca-teste')!;
    const cost = (abilities: string[], modifiers: CharacterRecord['modifiers'] = []) =>
      support.computeSheet(build({ abilities: abilities.map(ref), modifiers, spells: [{ id: 's', uid: faisca.uid, name: faisca.title }] }), rules).spells[0]!.cost;
    expect(cost([])).toBe(4);
    expect(cost(['poupar-teste', 'poupar-mais-teste'])).toBe(2); // vale só a maior redução
    expect(cost(['poupar-teste', 'metade-teste'])).toBe(1); // (4 – 1) / 2 = 1,5 → 1
    expect(cost([], [{ id: 'm', target: 'custoMagia.evocacao', op: 'add', value: '-9', source: 'Teste' }])).toBe(1);
    expect(cost([], [{ id: 'm', target: 'custoMagia.ilusao', op: 'add', value: '-2', source: 'Teste' }])).toBe(4);
  });

  it('escolhas permanentes: condições, atributo-chave, perícia treinada, deslocamentos, manobra e marcas de magia', () => {
    const faisca = findContent(rules, 'teste-fichas:faisca-teste')!;
    const sheetOf = (choices: Record<string, string[]>, patch: Partial<CharacterRecord> = {}) =>
      support.computeSheet(build({ choices, spells: [{ id: 's', uid: faisca.uid, name: faisca.title }], ...patch }), rules);
    const none = sheetOf({});
    expect(none.choices!.map((x) => x.key)).toEqual(['estilo', 'foco']);
    expect(none.choices!.find((x) => x.key === 'foco')).toMatchObject({ max: 2, options: [{ id: 'briga', label: 'Briga' }, { id: 'resistencia', label: 'Resistência' }] });
    const briga = none.skills.find((x) => x.id === 'briga')!.total;
    expect(none.maneuver).toBe(briga);
    expect(none.movements).toBeUndefined();
    expect(none.situations!.some((x) => x.key === 'postura')).toBe(false);
    expect(none.spellMarks).toEqual([{ key: 'marcada', label: 'Marcada (–1)', source: 'Guardião' }]);
    expect(none.spells[0]!.cost).toBe(4);

    const escudo = sheetOf({ estilo: ['escudo'] });
    expect(escudo.dcs!.spells[0]).toMatchObject({ attribute: 'car', options: ['car'] });
    expect(escudo.skills.find((x) => x.id === 'alerta')!.trained).toBe(true);
    expect(escudo.movements).toEqual([{ key: 'voo', label: 'Voo', value: 9, sources: ['Guardião'] }]);
    expect(sheetOf({ estilo: ['escudo'] }, { situations: { postura: 1 } }).movements![0]!.value).toBe(12); // vale o maior

    const lanca = sheetOf({ estilo: ['lanca'], sub: ['b'], foco: ['briga', 'resistencia', 'alerta'] });
    expect(lanca.choices!.map((x) => x.key)).toEqual(['estilo', 'sub', 'foco']);
    expect(lanca.choices!.find((x) => x.key === 'foco')!.value).toEqual(['briga', 'resistencia']);
    expect(lanca.maneuver).toBe(briga + 2);
    expect(lanca.context.poderes).toMatchObject({ tormenta: 1 });
    expect(lanca.context.escolha).toMatchObject({ estilo_lanca: 1, estilo_escudo: 0, sub_b: 1, foco_briga: 1 });

    const marcada = sheetOf({}, { spells: [{ id: 's', uid: faisca.uid, name: faisca.title, marks: ['marcada', 'inexistente'] }] });
    expect(marcada.spells[0]).toMatchObject({ cost: 3, marks: ['marcada'] });
  });

  it('situação ainda não liberada e poder ausente contam como zero (perícias e Defesa não zeram)', () => {
    const sheet = support.computeSheet(build(), rules, { missing: 'error' });
    expect(sheet.situations!.some((x) => x.key === 'alta')).toBe(false);
    expect(sheet.skills.find((x) => x.id === 'briga')!.total).toBeGreaterThan(0);
    expect(sheet.derived.values.defesa).toBe(11);
    expect(sheet.issues.filter((i) => i.id.startsWith('formula:'))).toEqual([]);
  });

  it('usos com PM (intensidade e rolagem), dano de magia com bônus por dado e custo com aprimoramentos', () => {
    const faisca = findContent(rules, 'teste-fichas:faisca-teste')!;
    const sheet = support.computeSheet(build({ spells: [{ id: 's', uid: faisca.uid, name: faisca.title }] }), rules);
    expect(sheet.uses).toEqual([
      { key: 'cura', label: 'Cura Teste', source: 'Guardião', effect: 'spend', options: [{ cost: 1, roll: '1d8+1' }, { cost: 2, roll: '2d8+2' }] },
      { key: 'firme', label: 'Firme', source: 'Guardião', effect: 'spend', options: [{ cost: 3 }] },
      { key: 'folego', label: 'Fôlego', source: 'Guardião', effect: 'recover', options: [{ cost: 1 }] },
    ]); // "alto" só no 5º nível
    expect(sheet.spells[0]).toMatchObject({ damage: '3d6', damageType: 'fogo' });
    const lanca = support.computeSheet(build({ choices: { estilo: ['lanca'] }, spells: [{ id: 's', uid: faisca.uid, name: faisca.title }] }), rules);
    expect(lanca.spells[0]!.damage).toBe('3d6+3');
    const half = support.computeSheet(build({ abilities: [ref('poupar-teste'), ref('metade-teste')], spells: [{ id: 's', uid: faisca.uid, name: faisca.title }] }), rules);
    expect(half.spells[0]).toMatchObject({ cost: 1, costRule: { base: 4, adjust: -1, half: true } });
    expect(finalSpellCost(4 + 3, -1, true)).toBe(3); // aprimoramento de +3 PM entra antes da metade
    expect(finalSpellCost(4, 0, false)).toBe(4);
    expect(finalSpellCost(1, -5, false)).toBe(1);
  });

  it('dano sofrido: ordem do livro (resistência, metades, RD), Evasão e imunidade', () => {
    const base = { amount: 26, type: 'fogo', save: 'none' as const, halvings: 0, evasion: 0, rd: { fogo: 10 }, immune: [] as string[] };
    // Exemplo de "Ordem" (Regras do Jogo): Bola de Fogo de 26, redução de fogo 10, Durão.
    expect(damageTaken({ ...base, save: 'reflexosPassou', halvings: 1 })).toBe(0);
    expect(damageTaken({ ...base, save: 'reflexosPassou' })).toBe(3);
    expect(damageTaken({ ...base, halvings: 1 })).toBe(3);
    expect(damageTaken(base)).toBe(16);
    expect(damageTaken({ ...base, rd: {}, save: 'reflexosPassou', evasion: 1 })).toBe(0);
    expect(damageTaken({ ...base, rd: {}, save: 'reflexosFalhou', evasion: 1 })).toBe(26);
    expect(damageTaken({ ...base, rd: {}, save: 'reflexosFalhou', evasion: 2 })).toBe(13);
    expect(damageTaken({ ...base, rd: { geral: 2, fogo: 5 } })).toBe(19);
    expect(damageTaken({ ...base, type: 'perdaVida', rd: { geral: 5 } })).toBe(26);
    expect(damageTaken({ ...base, immune: ['fogo'] })).toBe(0);

    const sheet = support.computeSheet(build({ choices: { estilo: ['escudo'] } }), rules);
    expect(sheet.damage).toEqual({ resource: 'pv', evasion: 2, rd: { geral: 2, fogo: 5 }, immune: ['frio'], halvers: [{ key: 'resiste', label: 'Resiste (CD 13)', cost: 2 }], reducers: [] });
    expect(support.computeSheet(build(), rules).damage).toMatchObject({ evasion: 0, rd: {}, immune: [], halvers: [] });
  });

  it('Golpe Pessoal: vantagem, perda de PV, limite de PV e CD calculada no texto', () => {
    const base = build({ abilities: [ref('golpe-pessoal-teste')], inventory: inv('lanca-teste') });
    const none = support.computeSheet(base, rules).strikes![0]!;
    expect(none.advantage).toBeUndefined();
    expect(none.effects.find((x) => x.key === 'mira')!.text).toBe('Dois dados; Fortitude CD 13 anula.'); // 10 + 0 + For 3
    const st = support.computeSheet({ ...base, strikes: { 'golpe-pessoal-teste': { itemId: 'i0', effects: { mira: 1, sangue: 1, ultimo: 1 } } } }, rules).strikes![0]!;
    expect(st).toMatchObject({ advantage: true, lifeCost: 5, maxLifeFraction: 0.25, cost: 2 });
  });

  it('CD dos venenos e CD por escola de magia', () => {
    const faisca = findContent(rules, 'teste-fichas:faisca-teste')!;
    const sheet = support.computeSheet(
      build({
        abilities: [ref('veneno-teste')],
        spells: [{ id: 's', uid: faisca.uid, name: faisca.title }],
        modifiers: [{ id: 'm', target: 'cdMagia.evocacao', op: 'add', value: '2', source: 'Teste' }],
      }),
      rules,
    );
    expect(sheet.dcs!.poison).toBe(13);
    expect(sheet.spells[0]!.dc).toBe(12);
    expect(support.computeSheet(build(), rules).dcs!.poison).toBeUndefined();
  });
  it('Golpe Pessoal: alcance, ação completa, efeitos contra o alvo, arremesso e magia do Conjurador', () => {
    const faisca = findContent(rules, 'teste-fichas:faisca-teste')!;
    const base = build({ abilities: [ref('golpe-pessoal-teste')], inventory: inv('lanca-teste'), spells: [{ id: 's', uid: faisca.uid, name: faisca.title }] });
    const none = support.computeSheet(base, rules).strikes![0]!;
    expect(none).toMatchObject({ range: 'Corpo a corpo', cost: 1 });
    expect(none.target).toBeUndefined();
    const effects = { longe: 1, guiado: 1, fura: 1, empurra: 1, todos: 1, lento: 1, volta: 1, magico: 1 };
    const st = support.computeSheet({ ...base, strikes: { 'golpe-pessoal-teste': { itemId: 'i0', effects, spellId: 's' } } }, rules).strikes![0]!;
    expect(st).toMatchObject({ range: 'Curto', fullAction: true, target: { ignoreLight: true, ignoreRd: 10, push: true, area: true }, thrownOnly: true, thrownMismatch: true, spellCircle: 2, spellId: 's', spellCost: 4 });
    expect(st.cost).toBe(1 + 1 + 1 + 1 + 3 - 2 + 1 + 1 + 4); // efeitos + custo da Faísca (4 PM)
    // Magia acima do círculo ou ausente não entra no custo.
    const sem = support.computeSheet({ ...base, strikes: { 'golpe-pessoal-teste': { itemId: 'i0', effects: { magico: 1 }, spellId: 'x' } } }, rules).strikes![0]!;
    expect(sem.spellCost).toBeUndefined();
    expect(sem.cost).toBe(1);
  });

  it('ataques informam os dados do crítico e se são corpo a corpo', () => {
    const sheet = support.computeSheet(build({ inventory: inv('lanca-teste', 'adaga-teste') }), rules);
    expect(row(sheet, 'Lança Teste')).toMatchObject({ critDice: '1d8', melee: true, threat: 20, multiplier: 3 });
    expect(row(sheet, 'Adaga Teste (arremesso)')).toMatchObject({ critDice: '1d4', melee: false });
  });

  it('efeitos dos usos: ataque extra, teste, rolar de novo, opções contra o alvo, RD do escudo e situação', () => {
    const shield = findContent(rules, 'teste-fichas:broquel-teste')!;
    const sheet = support.computeSheet(
      build({
        abilities: [ref('tatica-teste')],
        inventory: [{ id: 'e', uid: shield.uid, name: shield.title, kind: 'armadura', qty: 1, slots: 1, equipped: true, fields: { ...shield.data.mechanics!.fields! } }],
      }),
      rules,
    );
    const u = (k: string) => sheet.uses!.find((x) => x.key === k)!;
    expect(u('extra')).toMatchObject({ effect: 'attack', attackHint: 'Soco', options: [{ cost: 2 }] });
    expect(u('apara')).toMatchObject({ effect: 'test', testBonus: 1 });
    expect(u('sorte').effect).toBe('reroll');
    expect(u('focoUso').effect).toBe('best');
    expect(u('rompe')).toMatchObject({ effect: 'target', target: { ignoreRd: 10 } });
    expect(u('raspa').target).toEqual({ halfOnMiss: true });
    expect(u('gira').target).toEqual({ perHit: 2 });
    expect(u('cabeca').target).toEqual({ flatFooted: true });
    expect(u('disparo')).toMatchObject({ effect: 'situation', situation: 'impetoTeste' });
    expect(sheet.damage!.reducers).toEqual([{ key: 'escudada', label: 'Escudada Teste', cost: 1, rd: 2 }]);
    // Sem escudo, o uso não aparece.
    expect(support.computeSheet(build({ abilities: [ref('tatica-teste')] }), rules).uses!.some((x) => x.key === 'escudada')).toBe(false);
  });
});
