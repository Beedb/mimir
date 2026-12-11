/**
 * Contrato dos adaptadores de sistema.
 *
 * O adaptador descreve a ESTRUTURA de um sistema (tipos de conteúdo, campos,
 * atributos, recursos, blocos de ficha, chaves de valores derivados).
 * As REGRAS (fórmulas, valores, textos) vêm sempre dos pacotes — o adaptador
 * não inventa conteúdo nem números.
 */
import type { Category, Entry } from '@/core/packages/schema';
import type { CharacterRecord } from '@/core/characters/types';
import type { SystemRules } from '@/core/characters/systemRules';
import type { DerivedResult, EvalContext, ValidationIssue, ValidationState } from '@/core/rules-engine';

export type FieldKind = 'text' | 'longtext' | 'number' | 'boolean' | 'select' | 'list' | 'expression';

export interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  options?: string[];
  help?: string;
  placeholder?: string;
}

export interface EntryTypeDef {
  id: string;
  label: string;
  plural: string;
  /** Categoria sugerida ao criar um assunto deste tipo. */
  defaultCategory?: string;
  /** Campos do editor estruturado. */
  fields: FieldDef[];
  /** Seções sugeridas para a página de leitura. */
  suggestedSections?: { id: string; title: string }[];
  /** O tipo aceita blocos mecânicos (requisitos, modificadores, ações, progressão). */
  mechanics?: { requirements?: boolean; modifiers?: boolean; actions?: boolean; progression?: boolean; formulas?: boolean };
}

export interface AttributeDef {
  id: string;
  label: string;
  abbr: string;
}

export interface DerivedKeyDef {
  key: string;
  label: string;
  description: string;
}

export interface SheetBlockDef {
  id: string;
  label: string;
  kind: 'identity' | 'attributes' | 'combat' | 'skills' | 'inventory' | 'abilities' | 'spells' | 'story' | 'notes' | 'experiences' | 'custom';
}

export interface SystemAdapter {
  id: string;
  name: string;
  shortName: string;
  description: string;
  publisher?: string;
  /** "ativo": adaptador implementado. "planejado": ainda sem adaptador. */
  status: 'ativo' | 'planejado';
  /** Cor de destaque do sistema (variável CSS ou cor). */
  accent: string;
  entryTypes: EntryTypeDef[];
  defaultCategories: Category[];
  attributes: AttributeDef[];
  resources: { id: string; label: string }[];
  derivedKeys: DerivedKeyDef[];
  sheetBlocks: SheetBlockDef[];
  /** Suporte a personagens e fichas (fase 5). Ausente: o sistema só tem biblioteca. */
  character?: CharacterSupport;
  /**
   * Tipo de conteúdo das criaturas/adversários (fichas avançadas de NPC, geradores de encontro).
   * `levelField`: campo de nível de desafio (ND, patamar…); `kindField`: campo de tipo da criatura.
   */
  creature?: { type: string; levelField?: string; levelLabel?: string; kindField?: string };
  /**
   * Gerenciador de combate. Ausente: ordem livre e recursos informados à mão.
   * - `initiative.roll`: dado da rolagem (somado ao bônus); `creatureField`: campo da
   *   criatura com o bônus; `skill`: perícia da ficha com o bônus.
   * - `trackers`: campos numéricos da criatura acompanhados (PV, PM, Fadiga…); para
   *   personagens são usados os recursos da ficha (`resources`).
   * - `stats`: campos da criatura exibidos como referência (Defesa, Dificuldade…).
   */
  combat?: {
    initiative?: { roll: string; creatureField?: string; skill?: string };
    trackers: string[];
    stats?: string[];
  };
}

// ---------- Personagens ----------

export interface SheetAttribute {
  id: string;
  label: string;
  abbr: string;
  base: number;
  bonus: number;
  total: number;
}

export interface SheetSkill {
  /** Id da entrada da perícia no pacote. */
  id: string;
  uid: string;
  name: string;
  attribute: string;
  trained: boolean;
  other: number;
  total: number;
  onlyTrained: boolean;
  armorPenalty: boolean;
  classSkill: boolean;
}

export interface SheetAttack {
  itemId: string;
  name: string;
  attack: number;
  /** Fórmula de dano já com o bônus (ex.: "1d8+3"). */
  damage: string;
  /** Crítico já ajustado (ex.: "17/x3"). */
  critical?: string;
  /** Menor resultado do d20 que ameaça crítico e multiplicador, quando a arma os informa. */
  threat?: number;
  multiplier?: number;
  range?: string;
  damageType?: string;
  /** Dados que o crítico multiplica (os da arma, com passos; sem bônus nem dados extras). */
  critDice?: string;
  /** Ataque corpo a corpo (flanquear e alvo caído dependem disso). */
  melee?: boolean;
}

export interface SheetSpell {
  id: string;
  name: string;
  circle?: number;
  /** Custo em recurso (ex.: PM); null quando o pacote não define. */
  cost: number | null;
  uid?: string;
  /** Aprimoramentos com custo extra lidos do texto da magia ("+1 PM: …"). */
  enhancements?: { cost: number; text: string }[];
  /** CD para resistir à magia (quando ela pede teste de resistência). */
  dc?: number;
  /** Marcas postas pelo jogador (ex.: magia escolhida da Linhagem Rubra). */
  marks?: string[];
  /** Ajustes de custo, para recalcular com aprimoramentos (veja finalSpellCost). */
  costRule?: { base: number; adjust: number; half: boolean };
  /** Dano da magia (já com bônus por dado) e o tipo. */
  damage?: string;
  damageType?: string;
}

export interface SheetDamage {
  /** Recurso que recebe o dano (PV). */
  resource: string;
  /** 0 = sem Evasão; 1 = Evasão; 2 = Evasão Aprimorada. */
  evasion: number;
  /** RD por tipo ("geral" = qualquer dano). */
  rd: Record<string, number>;
  immune: string[];
  halvers: { key: string; label: string; cost: number }[];
  /** Usos que dão RD contra um dano (Bloqueio com Escudo). */
  reducers?: { key: string; label: string; cost: number; rd: number }[];
}

/** Uso de habilidade com custo (Durão, Cura pelas Mãos…): uma opção por intensidade. */
export interface SheetUse {
  key: string;
  label: string;
  source: string;
  /** spend: gasta PM; recover: recupera PM; temp: recebe PM temporários. */
  /** halve: gasta PM e reduz o dano sofrido à metade (aparece também no dano sofrido). */
  /** situation: gasta PM e liga a situação `situation`. attack: gasta PM e faz um ataque (extra) com a linha escolhida. */
  /** test: gasta PM e rola um teste de ataque com bônus `testBonus` (Aparar). reroll/best: rola de novo a última rolagem */
  /** (best: fica com o melhor). target: opção do ataque contra o alvo (`target`). reduce: RD `rd` contra um dano. */
  effect: 'spend' | 'recover' | 'temp' | 'halve' | 'situation' | 'attack' | 'test' | 'reroll' | 'best' | 'target' | 'reduce';
  options: { cost: number; roll?: string }[];
  situation?: string;
  /** Nome (ou parte) do ataque sugerido para o ataque extra (ex.: "Mordida"). */
  attackHint?: string;
  testBonus?: number;
  target?: { ignoreRd?: number; halfOnMiss?: boolean; perHit?: number; area?: boolean; flatFooted?: boolean };
  rd?: number;
}

export interface SheetIssue extends ValidationIssue {
  /** Identificador estável, usado para liberar exceções. */
  id: string;
}

export interface ClassFeature {
  className: string;
  level: number;
  text: string;
}

export interface ComputedSheet {
  attributes: SheetAttribute[];
  derived: DerivedResult;
  resources: { id: string; label: string; max: number; current: number; temp: number }[];
  skills: SheetSkill[];
  attacks: SheetAttack[];
  spells: SheetSpell[];
  classFeatures: ClassFeature[];
  load: { used: number; max: number | null };
  issues: SheetIssue[];
  state: ValidationState;
  /** Contexto de avaliação (para rolagens e fórmulas livres). */
  context: EvalContext;
  /** Nível indicado pela experiência (quando houver tabela). */
  levelByXp: number | null;
  nextLevelXp: number | null;
  /** Situações ligáveis na ficha (fúria, postura, alvo desprevenido…) e o valor atual (0 = desligada). */
  situations?: SheetSituation[];
  /** Cartas de domínio (Daggerheart): mão, reserva e efeitos. */
  domainCards?: { hand: number; handMax: number; cards: SheetDomainCard[] };
  /** Bônus em testes de resistência contra efeitos específicos (medo, veneno, magia…). */
  resistances?: SheetResistance[];
  /** Deslocamentos especiais (voo, natação, escalada…), em metros. */
  movements?: SheetResistance[];
  /** Bônus do teste de manobra de combate (Luta + tamanho e outros). */
  maneuver?: number;
  /** Escolhas permanentes (caminho, linhagem…). */
  choices?: SheetChoice[];
  /** Marcas que o jogador pode pôr nas magias. */
  spellMarks?: { key: string; label: string; source: string }[];
  /** Habilidades usadas gastando (ou recuperando) PM. */
  uses?: SheetUse[];
  /** Dados para calcular o dano sofrido (Evasão, RD por tipo, imunidades, metades). */
  damage?: SheetDamage;
  /** Classes de dificuldade dos efeitos do personagem. */
  dcs?: SheetDcs;
  strikes?: SheetStrike[];
}

export interface SheetChoice {
  key: string;
  label: string;
  options: { id: string; label: string }[];
  /** Quantas opções podem ser marcadas (1 = escolha única). */
  max: number;
  value: string[];
  source: string;
}

export interface SheetResistance {
  key: string;
  label: string;
  value: number;
  sources: string[];
}

export interface SheetDcs {
  /** CD por atributo ("CD Car" no texto de uma habilidade). */
  attributes: { id: string; abbr: string; value: number }[];
  /** CD das magias de cada classe conjuradora (pelo atributo-chave). */
  spells: { classUid: string; className: string; attribute: string; value: number; options: string[] }[];
  /** CD dos venenos aplicados pelo personagem (atributo-chave Int). */
  poison?: number;
}

/** Ataque montado pelo jogador (ex.: Golpe Pessoal): efeitos com custo, aplicados num ataque. */
export interface SheetStrike {
  abilityId: string;
  name: string;
  /** Linha de ataque usada como base (id em `attacks`). */
  itemId?: string;
  effects: { key: string; label: string; cost: number; max: number; value: number; text: string; advantage?: boolean; lifeCost?: number; maxLifeFraction?: number }[];
  /** Custo total em PM (mínimo 1). */
  cost: number;
  /** Teste de ataque com dois dados, usando o melhor (Preciso). */
  advantage?: boolean;
  /** PV perdidos ao usar (Sacrifício). */
  lifeCost?: number;
  /** Só pode ser usado com PV ≤ esta fração do máximo (Perto da Morte). */
  maxLifeFraction?: number;
  attack?: SheetAttack;
  /** Alcance do golpe (Distante aumenta um passo). */
  range?: string;
  /** Exige uma ação completa (Lento). */
  fullAction?: boolean;
  /** Efeitos contra o alvo: Teleguiado, Penetrante, Impactante, Amplo (todas as criaturas em alcance curto). */
  target?: { ignoreLight?: boolean; ignoreRd?: number; push?: boolean; area?: boolean };
  /** Conjurador: círculo máximo da magia e a magia escolhida (custo somado ao golpe). */
  spellCircle?: number;
  spellId?: string;
  spellCost?: number;
  /** Só com armas de arremesso (Ricocheteante); avisa se a arma base não é. */
  thrownOnly?: boolean;
  thrownMismatch?: boolean;
}

export interface SheetDomainCard {
  abilityId: string;
  uid?: string;
  name: string;
  domain: string;
  level: number;
  kind: string;
  /** Custo de troca (PF para trazer da reserva fora de um descanso). */
  swapCost: number;
  inHand: boolean;
  /** Foi para a reserva de vez (não volta para a mão). */
  permanentReserve: boolean;
  /** A carta manda ir para a reserva de vez depois de escolhida. */
  goesToPermanentReserve: boolean;
  /** Não conta para o limite da mão e não vai para a reserva. */
  outsideLimit: boolean;
  costs: { resource: string; amount: number }[];
  /** "descanso" ou "descanso longo", quando a carta é usada uma vez por descanso. */
  perRest?: string;
  used: boolean;
  /** Marcadores (ou o valor do dado) na carta, quando ela guarda marcadores. */
  markers?: number;
  choices?: { key: string; label: string; on: boolean }[];
  choiceCount?: number;
  /** Bônus nas Experiências ("+3 em uma ou +2 em duas"); applied = já aplicado. */
  experiences?: { applied: boolean };
  effects: { label: string; active: boolean; hint?: string }[];
}

export interface SheetSituation {
  key: string;
  label: string;
  /** Intensidade máxima (1 = liga/desliga; mais = níveis, ex.: PM extras gastos). */
  max: number;
  value: number;
  source: string;
}

export interface RaceBonusInfo {
  fixed: Record<string, number>;
  /** Bônus livres (ex.: "+1 em três atributos diferentes"). */
  free?: { count: number; amount: number; exclude: string[] };
  /** Variantes (ex.: duas heranças com bônus diferentes). */
  variants?: { label: string; fixed: Record<string, number> }[];
}

export interface PointBuy {
  budget: number;
  /** Custo de cada valor de atributo. */
  costs: Record<number, number>;
  min: number;
  max: number;
}

export interface ClassSkillInfo {
  /** Perícias concedidas (ids de entradas). */
  fixed: string[];
  /** Grupos "X ou Y": escolhe uma de cada. */
  alternatives: string[][];
  /** Quantidade de perícias à escolha. */
  choose: number;
  options: string[];
}

export interface CharacterSupport {
  /** Valor inicial de um atributo. */
  defaultAttributeValue: number;
  /** Fórmula de rolagem de atributos (método "rolagem"). */
  attributeRoll?: string;
  /** Converte o total rolado em valor de atributo (tabela do pacote). */
  rollToValue?(rules: SystemRules, total: number): number | undefined;
  pointBuy(rules: SystemRules): PointBuy | null;
  raceBonuses(entry: Entry | undefined): RaceBonusInfo;
  classSkills(entry: Entry | undefined, rules: SystemRules): ClassSkillInfo;
  /** XP mínimo de cada nível (índice 0 = nível 1); null sem tabela. */
  xpTable(rules: SystemRules): number[] | null;
  /** Fórmula ou valor do dinheiro inicial do nível. */
  startingMoney(rules: SystemRules, level: number): string | null;
  /** Itens e perícias sugeridos pela origem. */
  originInfo(entry: Entry | undefined): {
    items: string[];
    benefits: string[];
    /** Perícias e poderes que podem ser escolhidos como benefício (nomes). */
    skills?: string[];
    powers?: string[];
    /** Id da entrada do poder próprio da origem. */
    ownPower?: string;
  };
  /** Perícias à escolha que a raça bonifica (ex.: "+2 em duas perícias"). */
  raceSkillChoice?(entry: Entry | undefined): { count: number; amount: number; source: string } | null;
  /** Nomes dos poderes concedidos pela divindade. */
  deityPowers(entry: Entry | undefined): string[];
  /** Habilidades de raça. */
  raceAbilities(entry: Entry | undefined): string[];
  /** Círculo de uma magia do pacote. */
  spellCircle(entry: Entry | undefined): number | undefined;
  /** Rótulo do recurso gasto ao lançar magias. */
  spellResource?: string;
  /** Dados dos testes de atributo (padrão "1d20"). */
  testDice?: string;
  /** Rótulos das escolhas de construção; `null` esconde o campo (ex.: sistema sem divindade). */
  labels?: { race?: string; origin?: string; deity?: string | null; subclass?: string };
  /** Criador próprio do sistema (o padrão é o passo a passo de Tormenta20). */
  creator?: 'daggerheart';
  /** Lembrete exibido ao subir de nível. */
  levelUpHint?: string;
  computeSheet(character: CharacterRecord, rules: SystemRules, opts?: { missing?: 'error' | 'zero' }): ComputedSheet;
}
