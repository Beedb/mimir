import { useEffect, useState } from 'react';
import { events, type MimirEvents } from '@/core/events/eventBus';
import { Button, uiStyles as s } from '@/shared/components/ui';
import { Icon, type IconName } from '@/shared/components/Icon';
import { cx } from '@/shared/utilities/cx';

type Toast = MimirEvents['notify'] & { id: number };

const ICONS: Record<Toast['kind'], IconName> = { info: 'info', success: 'check', warning: 'alert', error: 'alert' };
let counter = 0;

/** Exibe as notificações emitidas pelo evento "notify". */
export function NotificationProvider() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  useEffect(
    () =>
      events.on('notify', (n) => {
        const id = ++counter;
        setToasts((t) => [...t.slice(-4), { ...n, id }]);
        const ttl = n.kind === 'error' ? 9000 : n.kind === 'warning' ? 7000 : 4000;
        setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ttl);
      }),
    [],
  );
  return (
    <div className={s.toasts} role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={cx(s.toast, s[`toast-${t.kind}`])}>
          <Icon name={ICONS[t.kind]} size={18} />
          <div>
            <div>{t.message}</div>
            {t.detail && <div className={s.toastDetail}>{t.detail}</div>}
          </div>
          <Button variant="ghost" size="sm" icon="x" iconOnly onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
            Fechar
          </Button>
        </div>
      ))}
    </div>
  );
}
