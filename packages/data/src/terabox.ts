import SparkMD5 from 'spark-md5';

/**
 * TeraBox com a conta da própria igreja, do mesmo jeito que o site faz no navegador.
 *
 * Não existe API oficial pública do TeraBox para enviar arquivos. Este cliente segue a documentação
 * não oficial (engenharia reversa da interface web) em github.com/herobenhero/1024TeraBox-REST-API:
 * sessão pelo cookie `ndus` + `jsToken`/`bdstoken`; precreate → superfile2 (blocos de 4 MB) → create.
 * Se o TeraBox mudar o site, isto pode parar de funcionar até ser ajustado.
 *
 * As credenciais ficam só no aparelho (localStorage do app do PC); nunca vão para a nuvem.
 */
export interface TeraboxCreds {
  ndus: string;
  jsToken: string;
  bdstoken: string;
  /** Domínio do site em que a conta entrou, ex.: 1024terabox.com */
  host: string;
  /** Servidor de envio dos blocos (PCS). */
  uploadHost: string;
  /** Pasta da igreja dentro do TeraBox, ex.: /Fotos IBM */
  root: string;
}

export const TERABOX_DEFAULTS: Pick<TeraboxCreds, 'host' | 'uploadHost' | 'root'> = {
  host: '1024terabox.com',
  uploadHost: 'szb-cdata.1024terabox.com', // exemplo da documentação; pode ser trocado em Configurações
  root: '/Fotos IBM',
};
const KEY = 'ibm.terabox.creds';
export const TB_CHUNK = 4 * 1024 * 1024;
const APP = { app_id: '250528', web: '1', channel: 'dubox', clienttype: '0' };
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

export function loadTeraboxCreds(): TeraboxCreds | null {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as TeraboxCreds | null; return v?.ndus ? v : null; } catch { return null; }
}
export function saveTeraboxCreds(c: TeraboxCreds | null) {
  if (c) localStorage.setItem(KEY, JSON.stringify(c)); else localStorage.removeItem(KEY);
}

/**
 * Lê o que a pessoa copiou do navegador (DevTools → Rede → getinfo → "Copiar como cURL", ou só a URL + o cookie)
 * e separa ndus, jsToken, bdstoken e o domínio.
 */
export function parseTeraboxCapture(text: string): Partial<TeraboxCreds> {
  const t = text.replace(/\^/g, ''); // "Copiar como cURL (cmd)" do Windows escapa com ^
  const pick = (re: RegExp) => re.exec(t)?.[1];
  const out: Partial<TeraboxCreds> = {};
  const ndus = pick(/(?:^|[\s;'"])ndus=([^;'"\s&]+)/);
  if (ndus) out.ndus = decodeURIComponentSafe(ndus);
  const js = pick(/[?&]jsToken=([^&'"\s]+)/i) ?? pick(/"jsToken"\s*:\s*"([^"]+)"/i);
  if (js) out.jsToken = decodeURIComponentSafe(js);
  const bds = pick(/[?&]bdstoken=([^&'"\s]+)/i) ?? pick(/"bdstoken"\s*:\s*"([^"]+)"/i);
  if (bds) out.bdstoken = decodeURIComponentSafe(bds);
  const host = pick(/https?:\/\/((?:www\.)?[a-z0-9.-]*tera[a-z0-9.-]*\.[a-z]+)\/(?:api|main|rest)/i);
  if (host) out.host = host.toLowerCase().replace(/^www\./, '');
  return out;
}
/**
 * Procura jsToken e bdstoken no HTML da página do TeraBox (janela de login do app, sem DevTools).
 * O jsToken costuma vir escondido como `fn("…")` (às vezes codificado: fn%28%22…%22%29); o bdstoken em
 * "bdstoken":"…". Formato não oficial: se o TeraBox mudar a página, pode não achar (aí use o modo avançado).
 */
export function extractTeraboxTokens(html: string, vars: { js?: string; bd?: string } = {}): { jsToken?: string; bdstoken?: string } {
  const out: { jsToken?: string; bdstoken?: string } = {};
  if (vars.js && /^[A-Za-z0-9%]{16,}$/.test(vars.js)) out.jsToken = decodeURIComponentSafe(vars.js);
  if (vars.bd && /^[A-Za-z0-9]{16,}$/.test(vars.bd)) out.bdstoken = vars.bd;
  const texts = [html];
  // pedaços codificados (%22, %28…) também são procurados já decodificados
  for (const m of html.matchAll(/[A-Za-z0-9%._-]*fn%28%22[A-Za-z0-9%]+%22%29[A-Za-z0-9%._-]*/g)) texts.push(decodeURIComponentSafe(m[0]));
  for (const t of texts) {
    out.jsToken ??= /fn\(\s*["']([A-Za-z0-9]{16,})["']\s*\)/.exec(t)?.[1]
      ?? /["']?jsToken["']?\s*[:=]\s*["']([A-Za-z0-9%]{16,})["']/.exec(t)?.[1];
    out.bdstoken ??= /["']?bdstoken["']?\s*[:=]\s*["']([A-Za-z0-9]{16,})["']/.exec(t)?.[1];
  }
  if (out.jsToken) out.jsToken = decodeURIComponentSafe(out.jsToken);
  return out;
}

/** Plano B: baixa a página /main com o cookie ndus (pelo app do PC) e procura os tokens nela. */
export async function fetchTeraboxTokens(http: TbHttp, host: string, ndus: string): Promise<{ jsToken?: string; bdstoken?: string }> {
  const res = await http({ method: 'GET', url: `https://www.${host}/main`, headers: { Cookie: `ndus=${ndus}`, 'User-Agent': UA } });
  return res.status === 200 ? extractTeraboxTokens(res.body) : {};
}
function decodeURIComponentSafe(s: string) { try { return decodeURIComponent(s); } catch { return s; } }

export interface TbRequest {
  method: 'GET' | 'POST';
  url: string;
  headers: Record<string, string>;
  form?: Record<string, string>;
  file?: { field: string; name: string; bytes: Uint8Array };
}
export type TbHttp = (req: TbRequest) => Promise<{ status: number; body: string }>;

export class TeraboxError extends Error {
  constructor(message: string, readonly errno?: number) { super(message); }
}

export interface TbProgress { fileIndex: number; fileCount: number; fileName: string; bytesSent: number; bytesTotal: number }

export function md5Hex(bytes: Uint8Array): string {
  return SparkMD5.ArrayBuffer.hash(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
}
export function blockMd5s(bytes: Uint8Array): string[] {
  if (bytes.byteLength === 0) return [md5Hex(bytes)];
  const out: string[] = [];
  for (let o = 0; o < bytes.byteLength; o += TB_CHUNK) out.push(md5Hex(bytes.subarray(o, Math.min(o + TB_CHUNK, bytes.byteLength))));
  return out;
}
const joinPath = (...parts: string[]) => '/' + parts.flatMap((p) => p.split('/')).filter(Boolean).join('/');
/** Remove caracteres que o TeraBox/Windows não aceitam em nomes. */
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Fotos';

export class TeraboxClient {
  constructor(private c: TeraboxCreds, private http: TbHttp, private retries = 3) {}

  private headers(): Record<string, string> {
    const h = this.c.host;
    return { 'User-Agent': UA, Referer: `https://${h}/main?category=all`, Origin: `https://${h}`, Cookie: `ndus=${this.c.ndus}; PANWEB=1` };
  }
  private url(path: string, extra: Record<string, string> = {}, host = this.c.host) {
    const q = new URLSearchParams({ ...APP, jsToken: this.c.jsToken, ...extra });
    return `https://${host}${path}?${q}`;
  }
  private async call<T extends { errno?: number }>(req: TbRequest, what: string): Promise<T> {
    let last: unknown;
    for (let attempt = 0; attempt < this.retries; attempt++) {
      try {
        const r = await this.http(req);
        if (r.status === 401 || r.status === 403) throw new TeraboxError('O TeraBox recusou a sessão. Copie a sessão de novo em Configurações › TeraBox.', r.status);
        if (r.status >= 500) throw new Error(`TeraBox respondeu ${r.status}`);
        let data: T;
        try { data = JSON.parse(r.body) as T; } catch { throw new TeraboxError(`Resposta inesperada do TeraBox (${what}).`); }
        if (data.errno && data.errno !== 0) {
          const msg = AUTH_ERRNOS.has(data.errno)
            ? 'Sessão do TeraBox expirada ou inválida. Copie a sessão de novo em Configurações › TeraBox.'
            : `O TeraBox recusou (${what}, código ${data.errno}).`;
          throw new TeraboxError(msg, data.errno);
        }
        return data;
      } catch (e) {
        last = e;
        if (e instanceof TeraboxError) throw e; // erro de regra/sessão: não adianta repetir
        await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
      }
    }
    throw last instanceof Error ? last : new Error(String(last));
  }

  /** Confere a sessão e devolve o nome da conta. */
  async account(): Promise<{ name: string; usedGB?: number; totalGB?: number }> {
    const info = await this.call<{ errno: number; records?: { uname?: string; nick_name?: string }[] }>(
      { method: 'GET', url: this.url('/api/user/getinfo', { need_relation: '0', need_secret_info: '1' }), headers: this.headers() }, 'conta');
    const rec = info.records?.[0];
    let usedGB: number | undefined, totalGB: number | undefined;
    try {
      const q = await this.call<{ errno: number; used?: number; total?: number }>(
        { method: 'GET', url: this.url('/api/quota', { checkexpire: '1', checkfree: '1' }), headers: this.headers() }, 'espaço');
      if (q.total) { usedGB = (q.used ?? 0) / 1024 ** 3; totalGB = q.total / 1024 ** 3; }
    } catch { /* espaço é só informativo */ }
    return { name: rec?.nick_name || rec?.uname || 'conta do TeraBox', usedGB, totalGB };
  }

  async list(dir: string): Promise<{ path: string; name: string; isdir: boolean }[]> {
    const r = await this.call<{ errno: number; list?: { path: string; server_filename: string; isdir: number }[] }>(
      { method: 'GET', url: this.url('/api/list', { dir, num: '1000', order: 'name', desc: '0' }), headers: this.headers() }, 'listar pasta');
    return (r.list ?? []).map((x) => ({ path: x.path, name: x.server_filename, isdir: x.isdir === 1 }));
  }

  async mkdir(path: string): Promise<string> {
    const r = await this.call<{ errno: number; path?: string }>({
      method: 'POST', url: this.url('/rest/2.0/xpan/file', { method: 'create', bdstoken: this.c.bdstoken }), headers: this.headers(),
      form: { path, isdir: '1', size: '0', block_list: '[]', rtype: '0', jsToken: this.c.jsToken },
    }, 'criar pasta');
    return r.path ?? path;
  }

  /** Garante que cada pasta do caminho exista (cria as que faltam). */
  async ensureDir(path: string): Promise<string> {
    const parts = path.split('/').filter(Boolean);
    let cur = '';
    for (const p of parts) {
      const parent = cur || '/';
      const next = `${cur}/${p}`;
      const items = await this.list(parent).catch((e) => { if (e instanceof TeraboxError && e.errno === -9) return []; throw e; });
      if (!items.some((x) => x.isdir && x.name === p)) await this.mkdir(next);
      cur = next;
    }
    return cur || '/';
  }

  /** Envia um arquivo (precreate → blocos → create). Arquivo com mesmo nome ganha outro nome (rtype=1). */
  async uploadFile(path: string, bytes: Uint8Array, onBytes?: (sent: number) => void): Promise<string> {
    const md5s = blockMd5s(bytes);
    const size = String(bytes.byteLength);
    const pre = await this.call<{ errno: number; uploadid?: string; return_type?: number; block_list?: (number | string)[] }>({
      method: 'POST', url: this.url('/rest/2.0/xpan/file', { method: 'precreate', bdstoken: this.c.bdstoken }), headers: this.headers(),
      form: { path, size, autoinit: '1', block_list: JSON.stringify(md5s), rtype: '1', jsToken: this.c.jsToken },
    }, 'preparar envio');
    if (pre.return_type === 2) { onBytes?.(bytes.byteLength); return path; } // "envio instantâneo": o arquivo já existia no TeraBox
    if (!pre.uploadid) throw new TeraboxError('O TeraBox não devolveu o código do envio (uploadid).');
    const need = pre.block_list?.length && typeof pre.block_list[0] === 'number' ? (pre.block_list as number[]) : md5s.map((_, i) => i);
    const finalMd5 = [...md5s];
    let sent = 0;
    for (const i of need) {
      const chunk = bytes.subarray(i * TB_CHUNK, Math.min((i + 1) * TB_CHUNK, bytes.byteLength));
      const r = await this.call<{ errno?: number; md5?: string }>({
        method: 'POST', headers: this.headers(),
        url: this.url('/rest/2.0/pcs/superfile2', { method: 'upload', type: 'tmpfile', uploadid: pre.uploadid, path, partseq: String(i), uploadsign: '0' }, this.c.uploadHost),
        file: { field: 'file', name: 'blob', bytes: chunk },
      }, `enviar parte ${i + 1}`);
      if (r.md5) finalMd5[i] = r.md5;
      sent += chunk.byteLength;
      onBytes?.(sent);
    }
    const done = await this.call<{ errno: number; path?: string }>({
      method: 'POST', url: this.url('/rest/2.0/xpan/file', { method: 'create', bdstoken: this.c.bdstoken }), headers: this.headers(),
      form: { path, size, uploadid: pre.uploadid, block_list: JSON.stringify(finalMd5), isdir: '0', rtype: '1', jsToken: this.c.jsToken },
    }, 'finalizar envio');
    onBytes?.(bytes.byteLength);
    return done.path ?? path;
  }

  /** Cria "<pasta da igreja>/<nome>" e envia todas as fotos para lá. */
  async uploadFolder(folderName: string, files: { name: string; bytes: Uint8Array }[], onProgress?: (p: TbProgress) => void, signal?: AbortSignal) {
    const dir = await this.ensureDir(joinPath(this.c.root, safeName(folderName)));
    const total = files.reduce((n, f) => n + f.bytes.byteLength, 0);
    let before = 0;
    for (let i = 0; i < files.length; i++) {
      if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
      const f = files[i];
      await this.uploadFile(joinPath(dir, safeName(f.name)), f.bytes, (s) => onProgress?.({ fileIndex: i, fileCount: files.length, fileName: f.name, bytesSent: before + s, bytesTotal: total }));
      before += f.bytes.byteLength;
    }
    return { dir, url: `https://${this.c.host}/main?category=all&path=${encodeURIComponent(dir)}` };
  }
}

/** errno que a documentação/uso comum associam a login inválido. Outros códigos aparecem como "código N". */
const AUTH_ERRNOS = new Set([-6, 4000023]);
