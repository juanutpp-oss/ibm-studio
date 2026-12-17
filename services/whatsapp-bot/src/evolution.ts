// Cliente mínimo da Evolution API.
// ATENÇÃO: os caminhos e formatos abaixo seguem a documentação da Evolution API v2 conforme nosso
// entendimento; confirme na versão instalada (docs em https://doc.evolution-api.com/) antes de ir para produção.

export interface EvolutionConfig {
  baseUrl: string;
  apiKey: string;
  instance: string;
}

async function call<T>(cfg: EvolutionConfig, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', apikey: cfg.apiKey },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Evolution API ${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

/** Envia enquete nativa ao grupo. Retorna o id da mensagem (usado para casar os votos). */
export async function sendPoll(cfg: EvolutionConfig, groupJid: string, name: string, values: string[]): Promise<string> {
  const r = await call<{ key?: { id?: string } }>(cfg, 'POST', `/message/sendPoll/${encodeURIComponent(cfg.instance)}`, {
    number: groupJid,
    name,
    selectableCount: 1,
    values,
  });
  const id = r.key?.id;
  if (!id) throw new Error('Evolution API não retornou o id da mensagem da enquete.');
  return id;
}

/** QR Code para parear o número do bot. */
export async function getQrCode(cfg: EvolutionConfig): Promise<{ base64?: string; code?: string; pairingCode?: string }> {
  return call(cfg, 'GET', `/instance/connect/${encodeURIComponent(cfg.instance)}`);
}

export async function connectionState(cfg: EvolutionConfig): Promise<string> {
  const r = await call<{ instance?: { state?: string } }>(cfg, 'GET', `/instance/connectionState/${encodeURIComponent(cfg.instance)}`);
  return r.instance?.state ?? 'unknown';
}

export async function findGroupByName(cfg: EvolutionConfig, name: string): Promise<string | null> {
  const groups = await call<{ id: string; subject: string }[]>(cfg, 'GET', `/group/fetchAllGroups/${encodeURIComponent(cfg.instance)}?getParticipants=false`);
  return groups.find((g) => g.subject?.trim().toLowerCase() === name.trim().toLowerCase())?.id ?? null;
}
