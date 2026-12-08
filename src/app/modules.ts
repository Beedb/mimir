/**
 * Registro dos módulos funcionais (navegação, dashboard e estado de entrega).
 * `status` reflete a realidade: "disponível" só quando o módulo funciona de verdade.
 */
import type { IconName } from '@/shared/components/Icon';

export interface ModuleInfo {
  id: string;
  label: string;
  /** Rótulo curto do menu do topo (quando difere do rótulo). */
  short?: string;
  path: string;
  icon: IconName;
  description: string;
  status: 'disponivel' | 'planejado';
  /** Fase do documento mestre em que o módulo será entregue. */
  phase: number;
  group: 'principal' | 'bibliotecas' | 'mestre' | 'sistema';
  /** Itens previstos (exibidos na página de módulo planejado). */
  planned?: string[];
}

export const MODULES: ModuleInfo[] = [
  { id: 'dashboard', label: 'Início', path: '/', icon: 'home', description: 'Resumo e últimos assuntos consultados.', status: 'disponivel', phase: 1, group: 'principal' },
  {
    id: 'characters',
    label: 'Personagens',
    path: '/personagens',
    icon: 'person',
    description: 'Criador passo a passo e fichas por sistema.',
    status: 'disponivel',
    phase: 5,
    group: 'principal',
    planned: ['Criador guiado pelas regras do pacote', 'Fichas próprias de cada sistema', 'Validação em três estados', 'Rolagens com histórico', 'Inventário, progressão e histórico de alterações'],
  },
  {
    id: 'campaigns',
    label: 'Campanhas',
    path: '/campanhas',
    icon: 'scroll',
    description: 'Campanhas, sessões, participantes, personagens e registros.',
    status: 'disponivel',
    phase: 6,
    group: 'principal',
    planned: ['Visão geral e participantes', 'Diário livre e registro estruturado de sessões', 'Pistas, missões, decisões e consequências', 'Transferência de personagens entre campanhas'],
  },
  { id: 'libraries', label: 'Central de Bibliotecas', short: 'Bibliotecas', path: '/bibliotecas', icon: 'layers', description: 'Todas as bibliotecas em um só lugar.', status: 'disponivel', phase: 4, group: 'bibliotecas' },
  { id: 'rules', label: 'Biblioteca de Regras', short: 'Regras', path: '/regras', icon: 'grimoire', description: 'Consulta de regras e conteúdos dos sistemas.', status: 'disponivel', phase: 4, group: 'bibliotecas' },
  { id: 'packages', label: 'Pacotes', path: '/pacotes', icon: 'cabinet', description: 'Instalar, criar e atualizar o conteúdo dos sistemas.', status: 'disponivel', phase: 3, group: 'bibliotecas' },
  { id: 'documents', label: 'Biblioteca Documental', short: 'Documentos', path: '/documentos', icon: 'book', description: 'PDF, EPUB, DOCX, ODT, Markdown e imagens com leitores, anotações e versões.', status: 'disponivel', phase: 4, group: 'bibliotecas' },
  {
    id: 'images',
    label: 'Imagens',
    path: '/imagens',
    icon: 'image',
    description: 'Biblioteca central de imagens.',
    status: 'disponivel',
    phase: 8,
    group: 'bibliotecas',
    planned: ['Pastas, tags e favoritos', 'Corte, rotação e miniaturas preservando o original', 'Indicação de onde cada imagem é usada', 'Detecção de duplicatas'],
  },
  {
    id: 'gm-tools',
    label: 'Ferramentas do Mestre', short: 'Mestre',
    path: '/mestre',
    icon: 'crown',
    description: 'Utilitários, geradores e preparação de sessões.',
    status: 'disponivel',
    phase: 6,
    group: 'mestre',
    planned: ['Dados, calculadoras e tabelas', 'Geradores rápidos e avançados (baseados nas tabelas dos pacotes)', 'Preparação de sessões integrada às campanhas'],
  },
  {
    id: 'combat',
    label: 'Combate',
    path: '/combate',
    icon: 'swords',
    description: 'Gerenciador de combate (sem VTT).',
    status: 'disponivel',
    phase: 7,
    group: 'mestre',
    planned: ['Iniciativa, turnos e rodadas', 'PV, condições, efeitos e duração', 'Sincronização configurável com fichas', 'Gerador de encontros por sistema'],
  },
  {
    id: 'npcs',
    label: 'NPCs e Inimigos', short: 'NPCs',
    path: '/npcs',
    icon: 'skull',
    description: 'Fichas simples e avançadas, biblioteca pessoal e por campanha.',
    status: 'disponivel',
    phase: 6,
    group: 'mestre',
    planned: ['Fichas simples evoluindo para avançadas', 'Cópia independente ou vínculo com o original', 'Integração com campanhas, encontros e combate'],
  },
  {
    id: 'maps',
    label: 'Mapas',
    path: '/mapas',
    icon: 'map',
    description: 'Organização de mapas com camadas e marcadores.',
    status: 'disponivel',
    phase: 8,
    group: 'mestre',
    planned: ['Visualizador com zoom, pan e tela cheia', 'Camadas e marcadores com relações', 'Visibilidade pública, privada ou do mestre'],
  },
  { id: 'settings', label: 'Configurações', path: '/configuracoes', icon: 'settings', description: 'Aparência, dados, backup e preferências.', status: 'disponivel', phase: 1, group: 'sistema' },
];

export const MODULE_GROUPS: { id: ModuleInfo['group']; label: string }[] = [
  { id: 'principal', label: 'Mesa' },
  { id: 'bibliotecas', label: 'Bibliotecas' },
  { id: 'mestre', label: 'Mestre' },
  { id: 'sistema', label: 'Sistema' },
];
