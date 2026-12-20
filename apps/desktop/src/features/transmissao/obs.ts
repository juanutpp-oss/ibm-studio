// Controle do OBS Studio instalado, pelo obs-websocket v5 (já vem no OBS 28 ou mais novo:
// Ferramentas › Configurações do servidor WebSocket). O OBS pode ficar minimizado.
import { obsAuth } from '@ibm/core';

type Msg = { op: number; d: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
export interface ObsStatus { connected: boolean; scenes: string[]; program: string; streaming: boolean; recording: boolean; version?: string }

export class ObsClient {
  private ws: WebSocket | null = null;
  private pending = new Map<string, { res: (d: any) => void; rej: (e: Error) => void }>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  private seq = 0;
  status: ObsStatus = { connected: false, scenes: [], program: '', streaming: false, recording: false };
  onChange?: (s: ObsStatus) => void;

  private emit(p: Partial<ObsStatus>) { this.status = { ...this.status, ...p }; this.onChange?.(this.status); }

  connect(url: string, password: string, timeoutMs = 5000): Promise<void> {
    this.disconnect();
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      try { ws = new WebSocket(url); } catch (e) { reject(e as Error); return; }
      this.ws = ws;
      const timer = setTimeout(() => { ws.close(); reject(new Error('O OBS não respondeu. Ele está aberto e com o servidor WebSocket ligado?')); }, timeoutMs);
      ws.onerror = () => { clearTimeout(timer); reject(new Error(`Não consegui conectar ao OBS em ${url}.`)); };
      ws.onclose = (ev) => {
        clearTimeout(timer);
        if (ev.code === 4009) reject(new Error('Senha do OBS incorreta.'));
        this.pending.forEach((p) => p.rej(new Error('Conexão com o OBS fechada.')));
        this.pending.clear();
        this.emit({ connected: false });
      };
      ws.onmessage = async (ev) => {
        const msg = JSON.parse(String(ev.data)) as Msg;
        if (msg.op === 0) { // Hello
          const auth = msg.d.authentication ? await obsAuth(password, msg.d.authentication.salt, msg.d.authentication.challenge) : undefined;
          ws.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, authentication: auth, eventSubscriptions: 1 | 4 | 64 } })); // Geral, Cenas, Saídas
          this.status.version = msg.d.obsWebSocketVersion;
        } else if (msg.op === 2) { // Identified
          clearTimeout(timer);
          this.emit({ connected: true });
          await this.refresh().catch(() => {});
          resolve();
        } else if (msg.op === 7) { // RequestResponse
          const p = this.pending.get(msg.d.requestId);
          if (!p) return;
          this.pending.delete(msg.d.requestId);
          if (msg.d.requestStatus?.result) p.res(msg.d.responseData ?? {});
          else p.rej(new Error(msg.d.requestStatus?.comment || `O OBS recusou (${msg.d.requestType}).`));
        } else if (msg.op === 5) this.onEvent(msg.d.eventType, msg.d.eventData ?? {});
      };
    });
  }
  disconnect() { this.ws?.close(); this.ws = null; }

  request<T = any>(requestType: string, requestData?: object): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error('OBS desconectado.'));
    const requestId = `r${++this.seq}`;
    return new Promise((res, rej) => {
      this.pending.set(requestId, { res, rej });
      ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
      setTimeout(() => { if (this.pending.delete(requestId)) rej(new Error('O OBS demorou para responder.')); }, 8000);
    });
  }

  async refresh() {
    const [sc, st, rc] = await Promise.all([
      this.request<{ scenes: { sceneName: string; sceneIndex: number }[]; currentProgramSceneName: string }>('GetSceneList'),
      this.request<{ outputActive: boolean }>('GetStreamStatus').catch(() => ({ outputActive: false })),
      this.request<{ outputActive: boolean }>('GetRecordStatus').catch(() => ({ outputActive: false })),
    ]);
    // o OBS devolve a lista de baixo para cima
    this.emit({ scenes: [...sc.scenes].sort((a, b) => b.sceneIndex - a.sceneIndex).map((s) => s.sceneName), program: sc.currentProgramSceneName, streaming: st.outputActive, recording: rc.outputActive });
  }
  private onEvent(type: string, d: Record<string, any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (type === 'CurrentProgramSceneChanged') this.emit({ program: d.sceneName });
    else if (type === 'StreamStateChanged') this.emit({ streaming: !!d.outputActive });
    else if (type === 'RecordStateChanged') this.emit({ recording: !!d.outputActive });
    else if (type === 'SceneListChanged' || type === 'SceneCreated' || type === 'SceneRemoved' || type === 'SceneNameChanged') void this.refresh();
  }

  setScene(sceneName: string) { return this.request('SetCurrentProgramScene', { sceneName }); }
  toggleStream() { return this.request('ToggleStream'); }
  toggleRecord() { return this.request('ToggleRecord'); }
  /** Miniatura da cena (JPEG em data URL). */
  async screenshot(sourceName: string, width = 480): Promise<string> {
    const r = await this.request<{ imageData: string }>('GetSourceScreenshot', { sourceName, imageFormat: 'jpg', imageWidth: width, imageCompressionQuality: 70 });
    return r.imageData;
  }
}

export const obs = new ObsClient();
