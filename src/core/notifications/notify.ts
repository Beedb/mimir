import { events } from '@/core/events/eventBus';

/** Atalhos para notificações (exibidas pelo provedor de notificações). */
export const notify = {
  info: (message: string, detail?: string) => events.emit('notify', { kind: 'info', message, detail }),
  success: (message: string, detail?: string) => events.emit('notify', { kind: 'success', message, detail }),
  warning: (message: string, detail?: string) => events.emit('notify', { kind: 'warning', message, detail }),
  error: (message: string, detail?: string) => events.emit('notify', { kind: 'error', message, detail }),
};
