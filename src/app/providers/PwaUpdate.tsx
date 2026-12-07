/**
 * Registro do Service Worker e aviso de nova versão.
 * A atualização só é aplicada quando o usuário confirmar (dados nunca se perdem:
 * ficam no IndexedDB, independentes do cache da aplicação).
 */
import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { notify } from '@/core/notifications/notify';
import { Button } from '@/shared/components/ui';
import s from './PwaUpdate.module.css';

export function PwaUpdate() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.warn('[pwa] falha ao registrar o service worker', error);
    },
  });

  useEffect(() => {
    if (offlineReady) {
      notify.success('O Mímir está pronto para uso offline.');
      setOfflineReady(false);
    }
  }, [offlineReady, setOfflineReady]);

  if (!needRefresh) return null;
  return (
    <div className={s.banner} role="alert">
      <span>Uma nova versão do Mímir está disponível.</span>
      <Button size="sm" variant="primary" onClick={() => void updateServiceWorker(true)}>
        Atualizar agora
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
        Depois
      </Button>
    </div>
  );
}
