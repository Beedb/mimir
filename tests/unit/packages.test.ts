import { describe, expect, it } from 'vitest';
import { validatePackage, safeJsonParse } from '@/core/packages/validate';
import { applyDecisions, compareSemver, defaultDecisions, diffPackages, bumpVersion } from '@/core/packages/diff';
import { combinePackages, createExtension, duplicatePackage, slugify } from '@/core/packages/transform';
import { zPackage } from '@/core/packages/schema';
import { testPackage } from '../fixtures/test-package';

const parse = (o = {}) => zPackage.parse(testPackage(o));

describe('validação de pacotes', () => {
  it('aceita pacote válido', () => {
    const v = validatePackage(testPackage());
    expect(v.errors).toEqual([]);
    expect(v.ok).toBe(true);
  });

  it('rejeita formato errado', () => {
    expect(validatePackage({ format: 'outro' }).ok).toBe(false);
    expect(validatePackage(null).ok).toBe(false);
  });

  it('rejeita expressão insegura em mecânicas', () => {
    const pkg = testPackage();
    pkg.entries![0]!.mechanics = { requirements: [{ expr: 'window.alert(1)', message: 'x' }] };
    const v = validatePackage(pkg);
    expect(v.ok).toBe(false);
    expect(v.errors.join()).toMatch(/Expressão inválida/);
  });

  it('rejeita imagem com javascript:', () => {
    const pkg = testPackage();
    pkg.entries![0]!.image = 'javascript:alert(1)';
    expect(validatePackage(pkg).ok).toBe(false);
  });

  it('rejeita hierarquia com mais de três níveis', () => {
    const pkg = testPackage();
    pkg.categories!.push({ id: 'neta', name: 'Neta', parent: 'sub-a1' });
    expect(validatePackage(pkg).errors.join()).toMatch(/três níveis/);
  });

  it('rejeita ids duplicados e categorias inexistentes', () => {
    const pkg = testPackage();
    pkg.entries!.push({ ...pkg.entries![1]! });
    pkg.entries!.push({ id: 'orfao', type: 'regra', title: 'Órfão', category: 'nao-existe', sections: [] });
    const v = validatePackage(pkg);
    expect(v.errors.join()).toMatch(/duplicado/);
    expect(v.errors.join()).toMatch(/inexistente/);
  });

  it('avisa sobre fonte não declarada e tipo desconhecido', () => {
    const pkg = testPackage();
    pkg.entries![0]!.references = [{ source: 'livro-x' }];
    const v = validatePackage(pkg, { knownTypes: ['classe'] });
    expect(v.ok).toBe(true);
    expect(v.warnings.join()).toMatch(/livro-x/);
    expect(v.warnings.join()).toMatch(/não reconhecido/);
  });

  it('JSON com __proto__ é rejeitado', () => {
    expect(() => safeJsonParse('{"__proto__": {"x": 1}}')).toThrow(/proibida/);
  });
});

describe('comparação e atualização', () => {
  it('detecta adicionados, removidos e modificados', () => {
    const a = parse();
    const b = parse({ version: '1.1.0' });
    b.entries[0]!.title = 'Assunto Um (revisado)';
    b.entries = b.entries.filter((e) => e.id !== 'assunto-2');
    b.entries.push({ id: 'assunto-3', type: 'regra', title: 'Três', category: 'cat-a', sections: [] });
    const d = diffPackages(a, b);
    expect(d.summary).toEqual({ added: 1, removed: 1, modified: 1 });
    const mod = d.changes.find((c) => c.kind === 'modified')!;
    expect(mod.fields).toEqual(['title']);
  });

  it('aplica decisões individuais e preserva o rejeitado', () => {
    const a = parse();
    const b = parse({ version: '2.0.0' });
    b.entries[0]!.title = 'Novo título';
    b.entries = b.entries.filter((e) => e.id !== 'assunto-2');
    const d = diffPackages(a, b);
    const decisions = defaultDecisions(d);
    decisions['entry:assunto-1'] = false; // rejeita a modificação
    decisions['entry:assunto-2'] = false; // rejeita a remoção
    const r = applyDecisions(a, b, d, decisions);
    expect(r.version).toBe('2.0.0');
    expect(r.entries.find((e) => e.id === 'assunto-1')!.title).toBe('Assunto Um');
    expect(r.entries.some((e) => e.id === 'assunto-2')).toBe(true);
  });

  it('personalizações locais vêm rejeitadas por padrão', () => {
    const a = parse();
    const b = parse({ version: '1.0.1' });
    b.entries[0]!.summary = 'outro';
    const d = diffPackages(a, b, { locallyModifiedEntries: ['assunto-1'] });
    expect(d.changes[0]!.conflictsWithLocal).toBe(true);
    expect(defaultDecisions(d)['entry:assunto-1']).toBe(false);
  });

  it('semver', () => {
    expect(compareSemver('1.2.0', '1.10.0')).toBe(-1);
    expect(compareSemver('2.0.0', '2.0.0-beta')).toBe(1);
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(bumpVersion('1.2.3', 'minor')).toBe('1.3.0');
  });
});

describe('transformações', () => {
  it('duplicar torna conteúdo oficial em personalizado', () => {
    const off = parse({ origin: 'official' });
    const d = duplicatePackage(off, 'copia', 'Cópia');
    expect(d.origin).toBe('custom');
    expect(d.entries.every((e) => e.origin === 'custom')).toBe(true);
    expect(off.origin).toBe('official');
  });

  it('extensão referencia o pacote base', () => {
    const ext = createExtension(parse(), 'ext', 'Extensão');
    expect(ext.extends).toBe('teste-base');
    expect(ext.dependencies![0]!.id).toBe('teste-base');
  });

  it('combinar unifica categorias e renomeia conflitos', () => {
    const a = parse();
    const b = parse({ id: 'teste-b' });
    const { pkg, report } = combinePackages([a, b], { id: 'comb', name: 'Combinado' });
    expect(pkg.categories).toHaveLength(2);
    expect(pkg.entries).toHaveLength(4);
    expect(report.renamedEntries).toHaveLength(2);
    expect(validatePackage(pkg).ok).toBe(true);
  });

  it('não combina sistemas diferentes', () => {
    expect(() => combinePackages([parse(), parse({ id: 'x', system: 'daggerheart' })], { id: 'c', name: 'C' })).toThrow(/sistemas diferentes/);
  });

  it('slugify', () => {
    expect(slugify('Bárbaro da Fúria!')).toBe('barbaro-da-furia');
  });
});
