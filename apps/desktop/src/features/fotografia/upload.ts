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
 * TeraBox: PENDENTE. Links compartilhados (/s/...) são somente leitura; criar pastas e enviar
 * exige autenticar a conta proprietária. Não confirmamos uma API pública oficial e estável do
 * TeraBox para isso — validar antes de implementar (ver docs/PENDENCIAS.md).
 */
export function teraboxProvider(connected: boolean): CloudProvider {
  return {
    id: 'terabox',
    label: 'TeraBox da IBM',
    available: false,
    reason: connected ? 'Integração de upload ainda não implementada.' : 'Conta do TeraBox não autenticada (Configurações).',
    async upload() { throw new Error('Integração com TeraBox pendente.'); },
  };
}
