import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { Button, ButtonLink, EmptyState } from '@/shared/components/ui';

/** Tela de recuperação quando uma página falha. Os dados locais não são afetados. */
export function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : error instanceof Error ? error.message : String(error);
  const chunk = /dynamically imported module|Failed to fetch/i.test(message);
  return (
    <div style={{ padding: 32, maxWidth: 720, margin: '10vh auto' }}>
      <EmptyState
        icon="alert"
        title={chunk ? 'Parte do aplicativo não pôde ser carregada' : 'Algo deu errado nesta página'}
        actions={
          <>
            <ButtonLink to="/" icon="home">
              Voltar ao início
            </ButtonLink>
            <Button icon="refresh" variant="primary" onClick={() => location.reload()}>
              Recarregar
            </Button>
          </>
        }
      >
        <p>
          {chunk
            ? 'Provavelmente o Mímir foi atualizado ou você está offline antes do primeiro carregamento completo. Recarregue a página.'
            : 'Seus dados estão preservados no armazenamento local.'}
        </p>
        <code style={{ fontSize: 12, opacity: 0.7, wordBreak: 'break-word' }}>{message}</code>
      </EmptyState>
    </div>
  );
}
