import { ButtonLink, EmptyState } from '@/shared/components/ui';

export function NotFound() {
  return (
    <EmptyState icon="map" title="Página não encontrada" actions={<ButtonLink to="/" icon="home">Voltar ao início</ButtonLink>}>
      <p>Este caminho não existe no Mímir.</p>
    </EmptyState>
  );
}
