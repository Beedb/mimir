/**
 * Sistema de eventos internos tipado. Os módulos se comunicam por aqui
 * (ou por serviços do núcleo), evitando dependências diretas entre módulos.
 */
export interface MimirEvents {
  'packages:changed': { packageId?: string; reason: 'install' | 'update' | 'remove' | 'edit' | 'toggle' | 'restore' };
  'content:changed': { uid: string; reason: 'create' | 'edit' | 'delete' };
  'settings:changed': { section: string };
  'data:restored': { tables: string[] };
  'history:changed': { id: string };
  'notify': { kind: 'info' | 'success' | 'warning' | 'error'; message: string; detail?: string };
}

type Handler<T> = (payload: T) => void;

export class EventBus<E extends object> {
  private handlers = new Map<keyof E, Set<Handler<never>>>();

  on<K extends keyof E>(event: K, handler: Handler<E[K]>): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as Handler<never>);
    return () => this.off(event, handler);
  }

  off<K extends keyof E>(event: K, handler: Handler<E[K]>) {
    this.handlers.get(event)?.delete(handler as Handler<never>);
  }

  emit<K extends keyof E>(event: K, payload: E[K]) {
    for (const h of [...(this.handlers.get(event) ?? [])]) {
      try {
        (h as Handler<E[K]>)(payload);
      } catch (err) {
        console.error(`[eventos] erro no manipulador de "${String(event)}"`, err);
      }
    }
  }

  clear() {
    this.handlers.clear();
  }
}

export const events = new EventBus<MimirEvents>();
