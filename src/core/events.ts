/**
 * Tiny typed event bus. The game core emits facts ("merged", "chestOpened"),
 * the render and audio layers subscribe. Nothing in the core knows who listens.
 */
export type Handler<T> = (payload: T) => void;

export class EventBus<Events extends Record<string, unknown>> {
  private handlers: { [K in keyof Events]?: Handler<Events[K]>[] } = {};

  on<K extends keyof Events>(type: K, handler: Handler<Events[K]>): () => void {
    (this.handlers[type] ??= []).push(handler);
    return () => this.off(type, handler);
  }

  off<K extends keyof Events>(type: K, handler: Handler<Events[K]>): void {
    const list = this.handlers[type];
    if (!list) return;
    const i = list.indexOf(handler);
    if (i >= 0) list.splice(i, 1);
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    const list = this.handlers[type];
    if (!list) return;
    // Copy so a handler can unsubscribe itself while we iterate.
    for (const h of list.slice()) h(payload);
  }
}
