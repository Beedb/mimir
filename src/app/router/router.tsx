/**
 * Rotas do Mímir. Usa HashRouter: funciona em qualquer subdiretório do
 * GitHub Pages e no carregamento direto de qualquer página, sem rotas de servidor.
 * Cada módulo é carregado sob demanda (code splitting).
 */
import { createHashRouter } from 'react-router-dom';
import { MainLayout } from '@/app/layouts/MainLayout';
import { RouteError } from './RouteError';

export const router = createHashRouter([
  {
    path: '/',
    element: <MainLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, lazy: async () => ({ Component: (await import('@/modules/dashboard/DashboardPage')).DashboardPage }) },

      { path: 'regras', lazy: async () => ({ Component: (await import('@/modules/rules-library/LibraryHomePage')).LibraryHomePage }) },
      { path: 'regras/:systemId', lazy: async () => ({ Component: (await import('@/modules/rules-library/SystemPage')).SystemPage }) },
      { path: 'regras/:systemId/assunto/:uid', lazy: async () => ({ Component: (await import('@/modules/rules-library/SubjectPage')).SubjectPage }) },
      { path: 'regras/:systemId/novo', lazy: async () => ({ Component: (await import('@/modules/rules-library/editor/EntryEditorPage')).EntryEditorPage }) },
      { path: 'regras/:systemId/editar/:uid', lazy: async () => ({ Component: (await import('@/modules/rules-library/editor/EntryEditorPage')).EntryEditorPage }) },

      { path: 'bibliotecas', lazy: async () => ({ Component: (await import('@/modules/documents/LibrariesHubPage')).LibrariesHubPage }) },
      { path: 'documentos', lazy: async () => ({ Component: (await import('@/modules/documents/DocumentsLibraryPage')).DocumentsLibraryPage }) },
      { path: 'documentos/:id', lazy: async () => ({ Component: (await import('@/modules/documents/DocumentPage')).DocumentPage }) },
      { path: 'documentos/:id/ler', lazy: async () => ({ Component: (await import('@/modules/documents/ReaderPage')).ReaderPage }) },

      { path: 'pacotes', lazy: async () => ({ Component: (await import('@/modules/packages/PackagesPage')).PackagesPage }) },
      { path: 'pacotes/:packageId', lazy: async () => ({ Component: (await import('@/modules/packages/PackageDetailPage')).PackageDetailPage }) },

      { path: 'personagens', lazy: async () => ({ Component: (await import('@/modules/characters/CharactersPage')).CharactersPage }) },
      { path: 'personagens/novo', lazy: async () => ({ Component: (await import('@/modules/characters/CreatorPage')).CreatorPage }) },
      { path: 'personagens/:id', lazy: async () => ({ Component: (await import('@/modules/characters/SheetPage')).SheetPage }) },

      { path: 'configuracoes', lazy: async () => ({ Component: (await import('@/modules/settings/SettingsPage')).SettingsPage }) },
      { path: 'configuracoes/:section', lazy: async () => ({ Component: (await import('@/modules/settings/SettingsPage')).SettingsPage }) },

      { path: 'campanhas', lazy: async () => ({ Component: (await import('@/modules/campaigns/CampaignsPage')).CampaignsPage }) },
      { path: 'campanhas/:id', lazy: async () => ({ Component: (await import('@/modules/campaigns/CampaignPage')).CampaignPage }) },
      { path: 'campanhas/:id/sessoes/:sessionId', lazy: async () => ({ Component: (await import('@/modules/campaigns/SessionPage')).SessionPage }) },

      { path: 'npcs', lazy: async () => ({ Component: (await import('@/modules/npcs/NpcsPage')).NpcsPage }) },
      { path: 'npcs/:id', lazy: async () => ({ Component: (await import('@/modules/npcs/NpcPage')).NpcPage }) },

      {
        path: 'mestre',
        lazy: async () => ({ Component: (await import('@/modules/gm-tools/GmLayout')).GmLayout }),
        children: [
          { index: true, lazy: async () => ({ Component: (await import('@/modules/gm-tools/pages/GmHomePage')).GmHomePage }) },
          { path: 'dados', lazy: async () => ({ Component: (await import('@/modules/gm-tools/pages/DicePage')).DicePage }) },
          { path: 'calculadoras', lazy: async () => ({ Component: (await import('@/modules/gm-tools/pages/CalculatorsPage')).CalculatorsPage }) },
          { path: 'tabelas', lazy: async () => ({ Component: (await import('@/modules/gm-tools/pages/TablesPage')).TablesPage }) },
          { path: 'consulta', lazy: async () => ({ Component: (await import('@/modules/gm-tools/pages/RulesLookupPage')).RulesLookupPage }) },
          { path: 'geradores', lazy: async () => ({ Component: (await import('@/modules/gm-tools/pages/GeneratorsPage')).GeneratorsPage }) },
          { path: 'listas', lazy: async () => ({ Component: (await import('@/modules/gm-tools/pages/ListsPage')).ListsPage }) },
          { path: 'salvos', lazy: async () => ({ Component: (await import('@/modules/gm-tools/pages/SavedPage')).SavedPage }) },
          { path: 'preparacoes', lazy: async () => ({ Component: (await import('@/modules/gm-tools/pages/PrepsPage')).PrepsPage }) },
          { path: 'preparacoes/:id', lazy: async () => ({ Component: (await import('@/modules/gm-tools/pages/PrepPage')).PrepPage }) },
        ],
      },

      { path: 'combate', lazy: async () => ({ Component: (await import('@/modules/combat/CombatsPage')).CombatsPage }) },
      { path: 'combate/:id', lazy: async () => ({ Component: (await import('@/modules/combat/CombatPage')).CombatPage }) },

      { path: 'imagens', lazy: async () => ({ Component: (await import('@/modules/images/ImagesPage')).ImagesPage }) },
      { path: 'mapas', lazy: async () => ({ Component: (await import('@/modules/maps/MapsPage')).MapsPage }) },
      { path: 'mapas/:id', lazy: async () => ({ Component: (await import('@/modules/maps/MapPage')).MapPage }) },

      { path: '*', lazy: async () => ({ Component: (await import('./NotFound')).NotFound }) },
    ],
  },
]);
