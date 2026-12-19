import { TeraboxClient, type TeraboxCreds } from '@ibm/data';
import { isTauri, teraboxHttp } from '../../lib/platform';
// Provedores de envio das fotos editadas para a nuvem.
export interface UploadFile { name: string; blob: Blob }
export interface UploadProgress { fileIndex: number; fileCount: number; fileName: string; bytesSent: number; bytesTotal: number }
export interface UploadResult { folderUrl?: string; folderName: string; count: number }

export interface CloudProvider {
  id: 'terabox' | 'demo' | 'local';
  label: string;
  available: boolean;
  reason?: string;
  upload(folderName: string, files: UploadFile[], onProgress: (p: UploadProgress) => void, signal?: AbortSignal): Promise<UploadResult>;
}

/** Simulação para demonstrar o fluxo (não envia nada). */
export const demoProvider: CloudProvider = {
  id: 'demo',
  label: 'Simulação (demonstração)',
  available: true,
  async upload(folderName, files, onProgress, signal) {
    const total = files.reduce((s, f) => s + f.blob.size, 0);
    let sent = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const steps = 8;
      for (let k = 1; k <= steps; k++) {
        if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
        await new Promise((r) => setTimeout(r, 60 + Math.random() * 80));
        onProgress({ fileIndex: i, fileCount: files.length, fileName: f.name, bytesSent: sent + (f.blob.size * k) / steps, bytesTotal: total });
      }
      sent += f.blob.size;
    }
    return { folderName, count: files.length };
  },
};

/** Salva localmente (download de cada arquivo; no Tauri: gravação na pasta escolhida — pendente). */
export const localProvider: CloudProvider = {
  id: 'local',
  label: 'Baixar para este computador',
  available: true,
  async upload(folderName, files, onProgress) {
    const total = files.reduce((s, f) => s + f.blob.size, 0);
    let sent = 0;
    for (let i = 0; i < files.length; i++) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(files[i].blob);
      a.download = `${folderName} - ${files[i].name}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      sent += files[i].blob.size;
      onProgress({ fileIndex: i, fileCount: files.length, fileName: files[i].name, bytesSent: sent, bytesTotal: total });
      await new Promise((r) => setTimeout(r, 250));
    }
    return { folderName, count: files.length };
  },
};

/**
 * TeraBox com a sessão da conta da igreja (Configurações › TeraBox), como se fosse a pessoa enviando pelo site.
 * Cria "<pasta da igreja>/<nome do culto>" e envia as fotos. Só no app instalado (o site bloqueia o navegador por CORS).
 */
export function teraboxProvider(creds: TeraboxCreds | null): CloudProvider {
  const reason = !isTauri() ? 'Só no app do computador' : !creds ? 'Conecte em Configurações › TeraBox' : undefined;
  return {
    id: 'terabox',
    label: creds ? `TeraBox (${creds.root})` : 'TeraBox da IBM',
    available: !reason,
    reason,
    async upload(folderName, files, onProgress, signal) {
      if (!creds) throw new Error('TeraBox não conectado.');
      const client = new TeraboxClient(creds, teraboxHttp);
      const list = await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.blob.arrayBuffer()) })));
      const r = await client.uploadFolder(folderName, list, onProgress, signal);
      return { folderName, folderUrl: r.url, count: files.length };
    },
  };
}
