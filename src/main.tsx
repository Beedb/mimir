import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/shared/styles/fonts';
import '@/shared/styles/global.css';
import { App } from '@/app/App';
import { initialize } from '@/app/initialization/initialize';

const root = createRoot(document.getElementById('root')!);

initialize()
  .then((result) => {
    root.render(
      <StrictMode>
        <App init={result} />
      </StrictMode>,
    );
  })
  .catch((err: unknown) => {
    console.error(err);
    root.render(
      <div style={{ padding: 32, fontFamily: 'system-ui', color: '#ebe2cf', background: '#0d0b0c', minHeight: '100vh' }}>
        <h1>Não foi possível iniciar o Mímir</h1>
        <p>O banco de dados local não pôde ser aberto. Verifique se o navegador permite armazenamento (IndexedDB) e se não está em modo privativo restrito.</p>
        <pre style={{ whiteSpace: 'pre-wrap' }}>{String(err instanceof Error ? err.message : err)}</pre>
      </div>,
    );
  });
