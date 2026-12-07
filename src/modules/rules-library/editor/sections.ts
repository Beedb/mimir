/**
 * Conversão entre Markdown com títulos (## / ###) e a estrutura de seções do assunto.
 * Usada pelo editor simples: o usuário escreve texto corrido e os títulos
 * viram seções navegáveis no índice lateral.
 */
import type { Reference, Section } from '@/core/packages/schema';
import { slugify, uniqueId } from '@/core/packages/transform';

const INTRO_ID = 'descricao';

export function markdownToSections(markdown: string, previous: Section[] = []): Section[] {
  const prevRefs = new Map<string, Reference[] | undefined>();
  const walk = (list: Section[]) =>
    list.forEach((sec) => {
      prevRefs.set(sec.id, sec.references);
      walk(sec.sections ?? []);
    });
  walk(previous);

  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const taken = new Set<string>();
  const result: Section[] = [];
  let current: Section | null = null;
  let currentSub: Section | null = null;
  let buffer: string[] = [];
  let inFence = false;

  const flush = () => {
    const text = buffer.join('\n').trim();
    buffer = [];
    const target = currentSub ?? current;
    if (target) target.content = text || undefined;
    else if (text) {
      const id = uniqueId(INTRO_ID, taken);
      taken.add(id);
      result.push(withRefs({ id, title: 'Descrição', content: text }, prevRefs));
    }
  };

  for (const line of lines) {
    if (/^```/.test(line.trim())) inFence = !inFence;
    const h2 = !inFence && /^##\s+(.+?)\s*#*$/.exec(line);
    const h3 = !inFence && /^###\s+(.+?)\s*#*$/.exec(line);
    if (h3 && current) {
      flush();
      const id = uniqueId(slugify(h3[1]!), taken);
      taken.add(id);
      currentSub = withRefs({ id, title: h3[1]!.trim() }, prevRefs);
      current.sections = [...(current.sections ?? []), currentSub];
      continue;
    }
    if (h2) {
      flush();
      const id = uniqueId(slugify(h2[1]!), taken);
      taken.add(id);
      current = withRefs({ id, title: h2[1]!.trim() }, prevRefs);
      currentSub = null;
      result.push(current);
      continue;
    }
    buffer.push(line);
  }
  flush();
  return result;
}

function withRefs(sec: Section, prev: Map<string, Reference[] | undefined>): Section {
  const refs = prev.get(sec.id);
  return refs?.length ? { ...sec, references: refs } : sec;
}

export function sectionsToMarkdown(sections: Section[]): string {
  const out: string[] = [];
  sections.forEach((sec, i) => {
    const isIntro = i === 0 && sec.id === INTRO_ID && sec.title === 'Descrição' && !sec.sections?.length;
    if (!isIntro) out.push(`## ${sec.title}`);
    if (sec.content) out.push(sec.content);
    for (const sub of sec.sections ?? []) {
      out.push(`### ${sub.title}`);
      if (sub.content) out.push(sub.content);
      // Seções além do terceiro nível são achatadas no editor simples.
      for (const deep of sub.sections ?? []) {
        out.push(`**${deep.title}**`);
        if (deep.content) out.push(deep.content);
      }
    }
  });
  return out.join('\n\n');
}

/** Verdadeiro se as seções têm mais níveis do que o editor simples representa. */
export function hasDeepSections(sections: Section[]): boolean {
  return sections.some((s) => (s.sections ?? []).some((sub) => (sub.sections ?? []).length > 0));
}
