// Barramento entre a janela principal e as janelas de saída (telão, palco, OBS).
// Tauri: eventos nativos. Navegador: BroadcastChannel.
import { isTauri } from './platform';

type Handler<T> = (payload: T) => void;

export function createBus<T>(name: string) {
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(name) : null;
  return {
    async publish(payload: T) {
      channel?.postMessage(payload);
      if (isTauri()) {
        const { emit } = await import('@tauri-apps/api/event');
        await emit(name, payload);
      }
    },
    subscribe(h: Handler<T>): () => void {
      const onMsg = (e: MessageEvent<T>) => h(e.data);
      channel?.addEventListener('message', onMsg);
      let unlisten: (() => void) | null = null;
      if (isTauri()) {
        void import('@tauri-apps/api/event').then(({ listen }) => listen<T>(name, (e) => h(e.payload)).then((u) => { unlisten = u; }));
      }
      return () => { channel?.removeEventListener('message', onMsg); unlisten?.(); };
    },
  };
}
