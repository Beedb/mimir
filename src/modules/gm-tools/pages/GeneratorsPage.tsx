/**
 * Geradores do mestre. Modo rápido (um clique) e avançado (filtros e opções).
 * Resultados são temporários até serem salvos na biblioteca pessoal.
 */
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { listLists } from "@/core/gm/repository";
import {
  expandTemplate,
  fieldValues,
  filterContents,
  missingLists,
  pickContents,
  weightedPick,
  type ContentFilter,
} from "@/core/gm/random";
import { rollableTables } from "@/core/gm/tables";
import type { RandomListRecord } from "@/core/gm/types";
import { notify } from "@/core/notifications/notify";
import {
  combatantFromContent,
  newCombat,
  saveCombat,
} from "@/core/combat/repository";
import { newNpc, npcFromContent, saveNpc } from "@/core/npcs/repository";
import type { ResolvedContent } from "@/core/packages/repository";
import { rollFormula } from "@/core/rules-engine";
import { creatureOf, entryTypeLabel, entryTypeOf } from "@/systems/registry";
import {
  Button,
  EmptyState,
  Field,
  Icon,
  Select,
  Tabs,
  TextArea,
  TextInput,
} from "@/shared/components/uiAll";
import { cx } from "@/shared/utilities/cx";
import { createId } from "@/shared/utilities/ids";
import { statFields } from "@/modules/npcs/helpers";
import { ResultCard, type TempResult } from "../components/ResultCard";
import { TableRoller } from "../components/TableRoller";
import { useGm } from "../useGm";
import { GENERATORS, type GeneratorDef } from "./generators";
import s from "../gm.module.css";

type Mode = "rapido" | "avancado";
const MODE_KEY = "mimir.gm.generatorMode";

export function GeneratorsPage() {
  const [params, setParams] = useSearchParams();
  const def =
    GENERATORS.find((g) => g.id === params.get("g")) ?? GENERATORS[0]!;
  const [mode, setModeState] = useState<Mode>(() =>
    localStorage.getItem(MODE_KEY) === "avancado" ? "avancado" : "rapido",
  );
  const setMode = (m: Mode) => {
    localStorage.setItem(MODE_KEY, m);
    setModeState(m);
  };
  const choose = (id: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.set("g", id);
        return n;
      },
      { replace: true },
    );
  const usesMode = def.source.type !== "tabela";

  return (
    <div
      className={s.twoCol}
      style={{ gridTemplateColumns: "minmax(200px, 0.6fr) minmax(0, 2.4fr)" }}
    >
      <nav className={s.panel} aria-label="Geradores">
        <ul className={s.list} style={{ maxHeight: "none" }}>
          {GENERATORS.map((g) => (
            <li key={g.id}>
              <button
                type="button"
                className={cx(s.listItem, g.id === def.id && s.listItemActive)}
                aria-current={g.id === def.id}
                onClick={() => choose(g.id)}
              >
                <span className={s.actions}>
                  <Icon name={g.icon} size={16} /> {g.label}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <section className={s.panel} aria-label={`Gerador de ${def.label}`}>
        <h2 className={s.panelTitle}>
          {def.label}
          {usesMode && (
            <Tabs<Mode>
              value={mode}
              onChange={setMode}
              items={[
                { id: "rapido", label: "Rápido" },
                { id: "avancado", label: "Avançado" },
              ]}
            />
          )}
        </h2>
        <p className={s.muted} style={{ margin: 0 }}>
          {def.description}
        </p>
        <Generator key={def.id} def={def} advanced={mode === "avancado"} />
      </section>
    </div>
  );
}

function Generator({
  def,
  advanced,
}: {
  def: GeneratorDef;
  advanced: boolean;
}) {
  const src = def.source;
  switch (src.type) {
    case "tabela":
      return <TableGen match={src.match} kind={def.id} />;
    case "lista":
      return (
        <ListGen
          def={def}
          kind={src.list}
          related={src.related}
          advanced={advanced}
        />
      );
    case "conteudo":
      return (
        <ContentGen
          def={def}
          types={src.types}
          any={src.any}
          advanced={advanced}
        />
      );
    case "npc":
      return <NpcGen advanced={advanced} />;
    case "encontro":
      return <EncounterGen advanced={advanced} />;
    case "combinacao":
      return <TemplateGen />;
  }
}

function useResults() {
  const [results, setResults] = useState<TempResult[]>([]);
  return {
    results,
    push: (r: Omit<TempResult, "id"> & { id?: string }) =>
      setResults((p) => [{ ...r, id: r.id ?? createId() }, ...p].slice(0, 30)),
    discard: (id: string) => setResults((p) => p.filter((x) => x.id !== id)),
  };
}

// ---------- Tabelas ----------

function TableGen({ match, kind }: { match: RegExp; kind: string }) {
  const { rules } = useGm();
  const all = useMemo(() => rollableTables(rules?.tables ?? []), [rules]);
  const tables = all.filter((t) => match.test(t.table.title));
  const [id, setId] = useState("");
  if (!rules) return null;
  if (!tables.length)
    return (
      <p className={s.muted}>
        Nenhuma tabela rolável correspondente nos pacotes ativos deste sistema.
      </p>
    );
  const rt = tables.find((t) => t.table.id === id) ?? tables[0]!;
  return (
    <>
      <Field label="Tabela" htmlFor="gen-table">
        <Select
          id="gen-table"
          value={rt.table.id}
          onChange={(e) => setId(e.target.value)}
        >
          {tables.map((t) => (
            <option key={t.table.id} value={t.table.id}>
              {t.table.title}
            </option>
          ))}
        </Select>
      </Field>
      <TableRoller
        key={rt.table.id}
        rt={rt}
        all={all}
        kind={kind}
        onOpenTable={(tid) =>
          all.some((t) => t.table.id === tid && match.test(t.table.title)) &&
          setId(tid)
        }
      />
      <p className={s.muted} style={{ margin: 0 }}>
        Tabelas citadas no resultado podem ser abertas em{" "}
        <Link to="/mestre/tabelas">Tabelas</Link>.
      </p>
    </>
  );
}

// ---------- Listas ----------

function ListGen({
  def,
  kind,
  related,
  advanced,
}: {
  def: GeneratorDef;
  kind: RandomListRecord["kind"];
  related?: RegExp;
  advanced: boolean;
}) {
  const { system, rules } = useGm();
  const lists = useLiveQuery(() => listLists(), []);
  const [listId, setListId] = useState("");
  const [count, setCount] = useState(1);
  const [unique, setUnique] = useState(true);
  const { results, push, discard } = useResults();
  const all = useMemo(() => rollableTables(rules?.tables ?? []), [rules]);
  const relatedTables = related
    ? all.filter((t) => related.test(t.table.title))
    : [];
  const [tableId, setTableId] = useState("");
  if (!lists) return null;
  const usable = lists.filter(
    (l) =>
      l.kind === kind && (!l.system || l.system === system) && l.items.length,
  );
  const chosen =
    advanced && listId ? usable.filter((l) => l.id === listId) : usable;

  const generate = () => {
    const pool = chosen.flatMap((l) =>
      l.items.map((it) => ({ ...it, list: l.name })),
    );
    const picks = weightedPick(pool, advanced ? count : 1, {
      unique: advanced ? unique : true,
    });
    try {
      const texts = picks.map((p) => expandTemplate(p.text, lists).text);
      push({
        kind: def.id,
        title: `${def.label}: ${texts.length === 1 ? texts[0]!.slice(0, 80) : `${texts.length} resultados`}`,
        text: texts.map((x) => `- ${x}`).join("\n"),
        source: `Listas: ${[...new Set(picks.map((p) => p.list))].join(", ")}`,
      });
    } catch (e) {
      notify.warning((e as Error).message);
    }
  };
  const rt =
    relatedTables.find((t) => t.table.id === tableId) ?? relatedTables[0];

  return (
    <>
      {!usable.length ? (
        <EmptyState
          icon="list"
          title={`Nenhuma lista de ${def.label.toLowerCase()}`}
          actions={<Link to={`/mestre/listas?novo=${kind}`}>Criar lista</Link>}
        >
          <p>
            Os sorteios usam suas listas pessoais (nada é inventado). Crie uma
            lista ou importe uma compartilhada.
          </p>
        </EmptyState>
      ) : (
        <>
          {advanced && (
            <div className={s.formGrid}>
              <Field label="Lista" htmlFor="gen-list">
                <Select
                  id="gen-list"
                  value={listId}
                  onChange={(e) => setListId(e.target.value)}
                >
                  <option value="">Todas as listas deste tipo</option>
                  {usable.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.items.length})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Quantidade" htmlFor="gen-count">
                <TextInput
                  id="gen-count"
                  type="number"
                  min={1}
                  max={50}
                  value={count}
                  onChange={(e) =>
                    setCount(
                      Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                    )
                  }
                />
              </Field>
              <Field label="Repetição" htmlFor="gen-uniq">
                <Select
                  id="gen-uniq"
                  value={unique ? "1" : "0"}
                  onChange={(e) => setUnique(e.target.value === "1")}
                >
                  <option value="1">Sem repetir</option>
                  <option value="0">Pode repetir</option>
                </Select>
              </Field>
            </div>
          )}
          <div className={s.actions}>
            <Button variant="primary" icon="dice" onClick={generate}>
              Gerar
            </Button>
            <span className={s.muted}>
              {chosen.length} lista(s),{" "}
              {chosen.reduce((a, l) => a + l.items.length, 0)} itens ·{" "}
              <Link to="/mestre/listas">editar listas</Link>
            </span>
          </div>
        </>
      )}
      {results.map((r) => (
        <ResultCard key={r.id} result={r} onDiscard={() => discard(r.id)} />
      ))}
      {rt && (
        <>
          <h3 className={s.panelTitle} style={{ marginTop: "var(--space-3)" }}>
            Tabelas dos pacotes
          </h3>
          {relatedTables.length > 1 && (
            <Select
              aria-label="Tabela relacionada"
              value={rt.table.id}
              onChange={(e) => setTableId(e.target.value)}
            >
              {relatedTables.map((t) => (
                <option key={t.table.id} value={t.table.id}>
                  {t.table.title}
                </option>
              ))}
            </Select>
          )}
          {relatedTables.length === 1 && (
            <span className={s.muted}>{rt.table.title}</span>
          )}
          <TableRoller key={rt.table.id} rt={rt} all={all} kind={def.id} />
        </>
      )}
    </>
  );
}

// ---------- Assuntos dos pacotes ----------

const contentLink = (system: string, c: ResolvedContent) =>
  `[${c.title}](#/regras/${system}/assunto/${encodeURIComponent(c.uid)})`;

function contentLine(
  system: string,
  c: ResolvedContent,
  keys: string[],
): string {
  const f = c.data.mechanics?.fields ?? {};
  const bits = keys
    .map((k) => f[k])
    .filter((v) => v !== undefined && v !== "")
    .map((v) => (Array.isArray(v) ? v.join(", ") : String(v)));
  return `- ${contentLink(system, c)}${bits.length ? ` — ${bits.join(" · ")}` : ""}${c.data.summary ? `  \n  _${c.data.summary.slice(0, 220).trim()}${c.data.summary.length > 220 ? "…" : ""}_` : ""}`;
}

function ContentGen({
  def,
  types,
  any,
  advanced,
}: {
  def: GeneratorDef;
  types: RegExp;
  any?: string;
  advanced: boolean;
}) {
  const { system, rules } = useGm();
  const [type, setType] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [count, setCount] = useState(1);
  const { results, push, discard } = useResults();
  if (!rules) return null;
  const available = [
    ...new Set(
      rules.contents.filter((c) => types.test(c.type)).map((c) => c.type),
    ),
  ].sort();
  const base: ContentFilter = { types: type ? [type] : available, any };
  const pool = filterContents(rules.contents, base);
  if (!pool.length)
    return (
      <p className={s.muted}>
        Nenhum assunto correspondente nos pacotes ativos deste sistema
        {any ? ` (procurando por “${any}”)` : ""}.
      </p>
    );
  const typeDef = type ? entryTypeOf(system, type) : undefined;
  const filterFields = (typeDef?.fields ?? [])
    .filter((f) => f.kind === "text" || f.kind === "select")
    .map((f) => ({ f, values: fieldValues(rules.contents, type, f.key, 60) }))
    .filter((x) => x.values.length > 1 && x.values.length <= 60);
  const keys = (type ? (typeDef?.fields ?? []) : [])
    .filter((f) => f.kind !== "longtext")
    .slice(0, 4)
    .map((f) => f.key);

  const generate = () => {
    const filter: ContentFilter = advanced
      ? { ...base, exactFields: fields, text: text || undefined }
      : base;
    const picks = pickContents(rules.contents, filter, advanced ? count : 1);
    if (!picks.length) return notify.info("Nada corresponde aos filtros.");
    const k = keys.length
      ? keys
      : (entryTypeOf(system, picks[0]!.type)?.fields ?? [])
          .filter((f) => f.kind !== "longtext")
          .slice(0, 3)
          .map((f) => f.key);
    push({
      kind: def.id,
      title:
        picks.length === 1
          ? `${def.label}: ${picks[0]!.title}`
          : `${def.label}: ${picks.length} sorteados`,
      text: picks.map((c) => contentLine(system, c, k)).join("\n"),
      source: `Pacotes · ${filterContents(rules.contents, filter).length} candidatos`,
    });
  };

  return (
    <>
      {advanced && (
        <div className={s.formGrid}>
          <Field label="Tipo" htmlFor="gen-ctype">
            <Select
              id="gen-ctype"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setFields({});
              }}
            >
              <option value="">
                Todos (
                {available.map((t) => entryTypeLabel(system, t)).join(", ")})
              </option>
              {available.map((t) => (
                <option key={t} value={t}>
                  {entryTypeLabel(system, t)}
                </option>
              ))}
            </Select>
          </Field>
          {filterFields.map(({ f, values }) => (
            <Field key={f.key} label={f.label} htmlFor={`gen-f-${f.key}`}>
              <Select
                id={`gen-f-${f.key}`}
                value={fields[f.key] ?? ""}
                onChange={(e) =>
                  setFields((p) => ({ ...p, [f.key]: e.target.value }))
                }
              >
                <option value="">Qualquer</option>
                {values.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
          ))}
          <Field label="Contém o texto" htmlFor="gen-ctext">
            <TextInput
              id="gen-ctext"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={80}
            />
          </Field>
          <Field label="Quantidade" htmlFor="gen-ccount">
            <TextInput
              id="gen-ccount"
              type="number"
              min={1}
              max={30}
              value={count}
              onChange={(e) =>
                setCount(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
              }
            />
          </Field>
        </div>
      )}
      <div className={s.actions}>
        <Button variant="primary" icon="dice" onClick={generate}>
          Gerar
        </Button>
        <span className={s.muted}>{pool.length} assunto(s) disponíveis</span>
      </div>
      {results.map((r) => (
        <ResultCard key={r.id} result={r} onDiscard={() => discard(r.id)} />
      ))}
    </>
  );
}

// ---------- NPCs ----------

const NPC_PARTS = [
  { type: "raca", label: "Raça" },
  { type: "ancestralidade", label: "Ancestralidade" },
  { type: "classe", label: "Classe" },
  { type: "origem", label: "Origem" },
  { type: "comunidade", label: "Comunidade" },
  { type: "divindade", label: "Divindade" },
] as const;

function NpcGen({ advanced }: { advanced: boolean }) {
  const { system, rules } = useGm();
  const lists = useLiveQuery(() => listLists(), []);
  const navigate = useNavigate();
  const [choice, setChoice] = useState<Record<string, string>>({
    divindade: "nenhum",
  });
  const [nameList, setNameList] = useState("");
  const { results, push, discard } = useResults();
  const [created, setCreated] = useState<
    Record<string, { name: string; concept: string; text: string }>
  >({});
  if (!rules || !lists) return null;
  const names = lists.filter(
    (l) =>
      l.kind === "nomes" &&
      (!l.system || l.system === system) &&
      l.items.length,
  );
  const traits = lists.filter(
    (l) =>
      l.kind === "tracos" &&
      (!l.system || l.system === system) &&
      l.items.length,
  );
  const parts = NPC_PARTS.map((p) => ({
    ...p,
    options: rules.contents.filter((c) => c.type === p.type),
  })).filter((p) => p.options.length);

  const generate = () => {
    try {
      const nl = nameList ? names.filter((l) => l.id === nameList) : names;
      const [nm] = weightedPick(nl.flatMap((l) => l.items));
      const name = nm ? expandTemplate(nm.text, lists).text : "";
      const picked: { label: string; c: ResolvedContent }[] = [];
      for (const p of parts) {
        const ch = advanced
          ? (choice[p.type] ?? "")
          : p.type === "divindade"
            ? "nenhum"
            : "";
        if (ch === "nenhum") continue;
        const c = ch
          ? p.options.find((o) => o.uid === ch)
          : weightedPick(p.options.map((o) => ({ o, weight: 1 })))[0]?.o;
        if (c) picked.push({ label: p.label, c });
      }
      const [tr] = weightedPick(traits.flatMap((l) => l.items));
      const trait = tr ? expandTemplate(tr.text, lists).text : "";
      const concept = picked
        .filter(
          (p) =>
            p.label === "Raça" ||
            p.label === "Ancestralidade" ||
            p.label === "Classe",
        )
        .map((p) => p.c.title)
        .join(" ");
      const text = [
        ...picked.map((p) => `- **${p.label}:** ${contentLink(system, p.c)}`),
        trait ? `- **Traço:** ${trait}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      const id = createId();
      setCreated((m) => ({
        ...m,
        [id]: { name: name || "NPC sem nome", concept, text },
      }));
      push({
        id,
        kind: "npc",
        title: name || `NPC ${concept}`.trim(),
        text: text || "_Nada sorteado._",
        source: "Listas pessoais + assuntos dos pacotes",
      });
    } catch (e) {
      notify.warning((e as Error).message);
    }
  };

  return (
    <>
      {!names.length && (
        <p className={s.muted} style={{ margin: 0 }}>
          Sem lista de nomes: o NPC sai sem nome.{" "}
          <Link to="/mestre/listas?novo=nomes">Criar lista de nomes</Link> ·
          listas de <em>Traços de NPC</em> também são usadas.
        </p>
      )}
      {!parts.length && (
        <p className={s.muted}>
          Os pacotes ativos não têm raças, classes ou origens para sortear.
        </p>
      )}
      {advanced && (
        <div className={s.formGrid}>
          {names.length > 1 && (
            <Field label="Lista de nomes" htmlFor="npcgen-names">
              <Select
                id="npcgen-names"
                value={nameList}
                onChange={(e) => setNameList(e.target.value)}
              >
                <option value="">Todas</option>
                {names.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {parts.map((p) => (
            <Field key={p.type} label={p.label} htmlFor={`npcgen-${p.type}`}>
              <Select
                id={`npcgen-${p.type}`}
                value={choice[p.type] ?? ""}
                onChange={(e) =>
                  setChoice((c) => ({ ...c, [p.type]: e.target.value }))
                }
              >
                <option value="">Aleatória</option>
                <option value="nenhum">Não sortear</option>
                {p.options.map((o) => (
                  <option key={o.uid} value={o.uid}>
                    {o.title}
                  </option>
                ))}
              </Select>
            </Field>
          ))}
        </div>
      )}
      <div className={s.actions}>
        <Button variant="primary" icon="dice" onClick={generate}>
          Gerar NPC
        </Button>
        <span className={s.muted}>
          Sem estatísticas: a ficha avançada pode ser completada depois, a
          partir dos pacotes.
        </span>
      </div>
      {results.map((r) => {
        const data = created[r.id];
        return (
          <ResultCard
            key={r.id}
            result={r}
            onDiscard={() => discard(r.id)}
            extra={
              <Button
                size="sm"
                icon="person"
                onClick={async () => {
                  const d = data ?? {
                    name: r.title,
                    concept: "",
                    text: r.text,
                  };
                  const rec = await saveNpc(
                    newNpc(system, "npc", {
                      name: d.name,
                      concept: d.concept,
                      description: d.text,
                    }),
                    `NPC "${d.name}" criado pelo gerador`,
                    "criar",
                  );
                  notify.success("NPC criado na biblioteca pessoal.");
                  navigate(`/npcs/${rec.id}`);
                }}
              >
                Criar NPC
              </Button>
            }
          />
        );
      })}
    </>
  );
}

// ---------- Encontros ----------

function EncounterGen({ advanced }: { advanced: boolean }) {
  const { system, rules } = useGm();
  const [nd, setNd] = useState("");
  const [kind, setKind] = useState("");
  const [tag, setTag] = useState("");
  const [count, setCount] = useState(1);
  const [qty, setQty] = useState("1");
  const { results, push, discard } = useResults();
  const [picksById, setPicksById] = useState<
    Record<string, { c: ResolvedContent; n: number }[]>
  >({});
  const navigate = useNavigate();
  if (!rules) return null;
  const cr = creatureOf(system);
  const creatures = rules.contents.filter((c) => c.type === cr.type);
  if (!creatures.length)
    return (
      <p className={s.muted}>
        Os pacotes ativos deste sistema não têm criaturas/adversários.
      </p>
    );
  const nds = fieldValues(rules.contents, cr.type, cr.levelField, 100);
  const kinds = cr.kindField
    ? fieldValues(rules.contents, cr.type, cr.kindField, 100)
    : [];
  const tags = [
    ...new Set(
      creatures
        .flatMap((c) => c.data.tags ?? [])
        .filter((t) => !t.startsWith(`${cr.levelLabel} `)),
    ),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));

  const generate = () => {
    const filter: ContentFilter = {
      types: [cr.type],
      exactFields: { [cr.levelField]: nd },
      fields: advanced && cr.kindField ? { [cr.kindField]: kind } : undefined,
      tag: advanced ? tag || undefined : undefined,
    };
    const picks = pickContents(rules.contents, filter, advanced ? count : 1);
    if (!picks.length)
      return notify.info("Nenhuma criatura corresponde aos filtros.");
    try {
      const counted: { c: ResolvedContent; n: number }[] = [];
      const lines = picks.map((c) => {
        const f = c.data.mechanics?.fields ?? {};
        const n =
          advanced && qty.trim() && qty.trim() !== "1"
            ? rollFormula(qty.trim())
            : null;
        const shown = (entryTypeOf(system, cr.type)?.fields ?? [])
          .filter(
            (x) =>
              x.kind !== "longtext" &&
              x.key !== cr.levelField &&
              x.key !== cr.kindField,
          )
          .slice(0, 3);
        const meta = [
          f[cr.levelField] !== undefined
            ? `${cr.levelLabel} ${String(f[cr.levelField])}`
            : "",
          cr.kindField && f[cr.kindField] ? String(f[cr.kindField]) : "",
          ...shown
            .filter((x) => f[x.key] !== undefined && f[x.key] !== "")
            .map((x) => `${x.label} ${String(f[x.key])}`),
        ]
          .filter(Boolean)
          .join(" · ");
        counted.push({ c, n: n ? Math.max(1, Math.min(30, n.total)) : 1 });
        return `- ${n ? `**${n.total}×** ` : ""}${contentLink(system, c)}${meta ? ` — ${meta}` : ""}${n ? ` _(${qty} = ${n.total})_` : ""}`;
      });
      const id = createId();
      setPicksById((m) => ({ ...m, [id]: counted }));
      push({
        id,
        kind: "encontro",
        title: `Encontro${nd ? ` (${cr.levelLabel} ${nd})` : ""}: ${picks.map((p) => p.title).join(", ")}`,
        text: `${lines.join("\n")}\n\n_Sem balanceamento automático: confira o nível de desafio e ajuste à mesa._`,
        source: `Criaturas dos pacotes · ${filterContents(rules.contents, filter).length} candidatas`,
      });
    } catch (e) {
      notify.warning(`Quantidade inválida: ${(e as Error).message}`);
    }
  };

  return (
    <>
      <div className={s.formGrid}>
        <Field label={cr.levelLabel} htmlFor="enc-nd">
          <Select
            id="enc-nd"
            value={nd}
            onChange={(e) => setNd(e.target.value)}
          >
            <option value="">Qualquer</option>
            {nds.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        {advanced && (
          <>
            {kinds.length > 0 && (
              <Field label="Tipo de criatura" htmlFor="enc-kind">
                <Select
                  id="enc-kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value)}
                >
                  <option value="">Qualquer</option>
                  {kinds.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {tags.length > 0 && (
              <Field label="Etiqueta (ambiente, grupo…)" htmlFor="enc-tag">
                <Select
                  id="enc-tag"
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                >
                  <option value="">Qualquer</option>
                  {tags.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Criaturas diferentes" htmlFor="enc-count">
              <TextInput
                id="enc-count"
                type="number"
                min={1}
                max={10}
                value={count}
                onChange={(e) =>
                  setCount(
                    Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                  )
                }
              />
            </Field>
            <Field
              label="Quantidade de cada"
              htmlFor="enc-qty"
              help="Número ou fórmula (ex.: 1d4+1)."
            >
              <TextInput
                id="enc-qty"
                mono
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                maxLength={40}
              />
            </Field>
          </>
        )}
      </div>
      <div className={s.actions}>
        <Button variant="primary" icon="dice" onClick={generate}>
          Gerar encontro
        </Button>
        <span className={s.muted}>
          Sem cálculo automático de dificuldade: confira o nível de desafio e
          ajuste à mesa.
        </span>
      </div>
      {results.map((r) => (
        <ResultCard
          key={r.id}
          result={r}
          onDiscard={() => discard(r.id)}
          extra={
            <>
              <Button
                size="sm"
                icon="skull"
                onClick={async () => {
                  const list = (picksById[r.id] ?? []).map((p) => p.c);
                  const keys = statFields(system).map((f) => f.key);
                  for (const c of list)
                    await npcFromContent(c, {
                      mode: "copia",
                      kind: "inimigo",
                      statKeys: keys,
                    });
                  notify.success(
                    `${list.length} inimigo(s) copiado(s) para a biblioteca pessoal.`,
                  );
                }}
              >
                Copiar como inimigos
              </Button>
              <Button
                size="sm"
                icon="swords"
                onClick={async () => {
                  const list = picksById[r.id] ?? [];
                  const combat = newCombat(system, {
                    name: `Encontro: ${list.map((p) => p.c.title).join(", ")}`.slice(
                      0,
                      200,
                    ),
                  });
                  for (const { c, n } of list)
                    for (let i = 1; i <= n; i++)
                      combat.combatants.push(
                        combatantFromContent(
                          c,
                          "inimigo",
                          n > 1 ? `${c.title} ${i}` : c.title,
                        ),
                      );
                  const saved = await saveCombat(
                    combat,
                    `Combate "${combat.name}" criado pelo gerador`,
                    "criar",
                  );
                  navigate(`/combate/${saved.id}`);
                }}
              >
                Iniciar combate
              </Button>
            </>
          }
        />
      ))}
    </>
  );
}

// ---------- Combinação livre ----------

const TEMPLATE_KEY = "mimir.gm.template";

function TemplateGen() {
  const { system } = useGm();
  const lists = useLiveQuery(() => listLists(), []);
  const [template, setTemplate] = useState(
    () => localStorage.getItem(TEMPLATE_KEY) ?? "",
  );
  const [count, setCount] = useState(1);
  const { results, push, discard } = useResults();
  if (!lists) return null;
  const usable = lists.filter((l) => !l.system || l.system === system);
  const missing = missingLists(template, usable);
  const generate = () => {
    localStorage.setItem(TEMPLATE_KEY, template);
    try {
      const outs = Array.from({ length: count }, () =>
        expandTemplate(template, usable),
      );
      push({
        kind: "combinacao",
        title:
          outs.length === 1
            ? outs[0]!.text.slice(0, 80)
            : `${outs.length} combinações`,
        text: outs.map((o) => `- ${o.text}`).join("\n"),
        source: `Modelo: ${template.slice(0, 80)}`,
      });
    } catch (e) {
      notify.warning((e as Error).message);
    }
  };
  return (
    <>
      <Field
        label="Modelo"
        htmlFor="tpl"
        help="Use {nome da lista} para sortear de uma lista e {1d6} para rolar. Itens das listas também podem conter marcadores."
      >
        <TextArea
          id="tpl"
          rows={3}
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          maxLength={2000}
        />
      </Field>
      {usable.length > 0 && (
        <div className={s.chips}>
          {usable.map((l) => (
            <button
              key={l.id}
              type="button"
              className={s.chip}
              onClick={() => setTemplate((t) => `${t}{${l.name}}`)}
              title="Inserir no modelo"
            >
              {"{"}
              {l.name}
              {"}"}
            </button>
          ))}
        </div>
      )}
      {!usable.length && (
        <p className={s.muted}>
          Você ainda não tem listas.{" "}
          <Link to="/mestre/listas">Criar listas</Link>
        </p>
      )}
      {missing.length > 0 && (
        <p className={s.muted}>Listas não encontradas: {missing.join(", ")}</p>
      )}
      <div className={s.actions}>
        <Field label="Quantidade" htmlFor="tpl-n">
          <TextInput
            id="tpl-n"
            type="number"
            min={1}
            max={30}
            value={count}
            onChange={(e) =>
              setCount(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
            }
          />
        </Field>
        <Button
          variant="primary"
          icon="dice"
          disabled={!template.trim() || missing.length > 0}
          onClick={generate}
        >
          Gerar
        </Button>
      </div>
      {results.map((r) => (
        <ResultCard key={r.id} result={r} onDiscard={() => discard(r.id)} />
      ))}
    </>
  );
}
