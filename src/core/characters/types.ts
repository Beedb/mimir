/**
 * Personagens e modelos. O registro é agnóstico de sistema; o significado de
 * atributos, perícias e recursos vem do adaptador e dos pacotes do sistema.
 */
import type { BaseRecord } from '@/core/database/types';

export type ModifierOp = 'add' | 'mul' | 'set' | 'min' | 'max';

/** Referência a um assunto de pacote (uid = "pacote:entrada"), com o nome guardado para exibição. */
export interface ContentRef {
  uid: string;
  name: string;
}

export interface ClassLevel extends ContentRef {
  levels: number;
}

export interface InventoryItem {
  id: string;
  uid?: string;
  name: string;
  /** Tipo do assunto de origem (arma, armadura, item…) ou "outro". */
  kind: string;
  qty: number;
  /** Espaços por unidade. */
  slots: number;
  equipped: boolean;
  /** Usos/cargas restantes (munição, consumíveis); null quando não se aplica. */
  charges?: number | null;
  durability?: string;
  notes?: string;
  /** Cópia dos campos estruturados do assunto no momento da inclusão. */
  fields?: Record<string, string | number | boolean | string[]>;
}

export interface CharacterAbility {
  id: string;
  uid?: string;
  name: string;
  /** Ex.: "Poder de combate", "Raça", "Origem". */
  source?: string;
  level?: number;
  notes?: string;
}

export interface CharacterSpell {
  id: string;
  uid?: string;
  name: string;
  circle?: number;
  notes?: string;
  /** Marcas da ficha (ex.: "rubra" = magia escolhida da Linhagem Rubra). */
  marks?: string[];
}

export interface CharacterModifier {
  id: string;
  /** Chave afetada: derivado (ex.: "defesa") ou "pericias.<id>". */
  target: string;
  op: ModifierOp;
  value: string;
  condition?: string;
  source: string;
}

export interface CharacterCondition {
  id: string;
  name: string;
  uid?: string;
  note?: string;
}

export interface Milestone {
  id: string;
  text: string;
  at: string;
}

export type SheetTemplate = 'padrao' | 'combate' | 'exploracao' | 'consulta' | 'personalizado';

export interface SheetLayoutBlock {
  id: string;
  hidden?: boolean;
  /** Largura em colunas de uma grade de 6. */
  size: 2 | 3 | 4 | 6;
}

export interface SheetLayout {
  template: SheetTemplate;
  blocks: SheetLayoutBlock[];
}

export interface CharacterRecord extends BaseRecord {
  /** "character" para personagens, "template" para modelos. */
  kind: 'character' | 'template';
  schemaVersion: 1;
  system: string;
  name: string;
  player?: string;
  concept?: string;
  /** Data URL de imagem (opcional). */
  portrait?: string;
  /** Imagem da biblioteca usada como retrato (`portrait` guarda uma cópia da miniatura). */
  portraitImageId?: string;
  campaignId?: string;

  level: number;
  xp: number;
  progression: 'nivel' | 'xp' | 'marcos';
  milestones: Milestone[];

  race?: ContentRef;
  /** Variante da raça (índice, na ordem do pacote), quando a raça tem variantes. */
  raceVariant?: number;
  origin?: ContentRef;
  deity?: ContentRef;
  /** Atributo-chave escolhido por classe (uid da classe → id do atributo), quando a classe oferece opções. */
  keyAttributes?: Record<string, string>;
  /** Golpes montados (ex.: Golpe Pessoal), por id da habilidade: ataque base e efeitos escolhidos. */
  strikes?: Record<string, { itemId?: string; effects: Record<string, number>; spellId?: string }>;
  /** Escolhas permanentes (caminho, linhagem, perícias de Especialista…): chave → opções marcadas. */
  choices?: Record<string, string[]>;
  /** Subclasse (sistemas que a usam, como Daggerheart). */
  subclass?: ContentRef;
  classes: ClassLevel[];
  /** Experiências (Daggerheart): frase livre com modificador. */
  experiences?: { id: string; name: string; value: number }[];

  /** Valores definidos na criação (pontos, rolagem ou livre). */
  baseAttributes: Record<string, number>;
  /** Bônus de raça e outros ajustes permanentes. */
  attributeBonuses: Record<string, number>;
  attributeMethod: 'pontos' | 'rolagem' | 'livre';

  /** Chave: id do assunto da perícia no pacote. */
  skills: Record<string, { trained: boolean; other?: number }>;
  abilities: CharacterAbility[];
  spells: CharacterSpell[];
  inventory: InventoryItem[];
  money: number;

  resources: Record<string, { current: number; temp: number }>;
  conditions: CharacterCondition[];
  /** Situações ligadas na ficha (chave → intensidade; 0 ou ausente = desligada). */
  situations?: Record<string, number>;
  modifiers: CharacterModifier[];
  /** Sobrescritas manuais de valores derivados. */
  overrides: Record<string, number>;
  /** Ids de problemas de validação liberados como exceção do mestre. */
  exceptions: string[];

  appearance?: string;
  story: string;
  notes: string;
  layout: SheetLayout;
}

export const CHARACTER_FORMAT = 'mimir.character';
export const CHARACTER_FORMAT_VERSION = 1;
