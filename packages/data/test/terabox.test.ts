import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { blockMd5s, parseTeraboxCapture, TB_CHUNK, TeraboxClient, TeraboxError, type TbRequest, type TeraboxCreds } from '../src/terabox';

const creds: TeraboxCreds = { ndus: 'NDUS1', jsToken: 'JS1', bdstoken: 'BD1', host: '1024terabox.com', uploadHost: 'up.1024terabox.com', root: '/Fotos IBM' };

/** TeraBox falso em memória, guardando o que o cliente chamou. */
function fakeServer(opts: { auth?: boolean; rapid?: boolean } = {}) {
  const dirs = new Set<string>(['/']);
  const files = new Map<string, number>();
  const calls: TbRequest[] = [];
  const uploads = new Map<string, { path: string; parts: Set<number> }>();
  const http = async (req: TbRequest) => {
    calls.push(req);
    const u = new URL(req.url);
    const ok = (o: object) => ({ status: 200, body: JSON.stringify({ errno: 0, ...o }) });
    if (opts.auth === false) return { status: 200, body: JSON.stringify({ errno: -6 }) };
    expect(req.headers.Cookie).toContain('ndus=NDUS1');
    expect(u.searchParams.get('jsToken')).toBe('JS1');
    if (u.pathname === '/api/user/getinfo') return ok({ records: [{ uname: 'igreja' }] });
    if (u.pathname === '/api/quota') return ok({ used: 2 * 1024 ** 3, total: 1024 ** 4 });
    if (u.pathname === '/api/list') {
      const dir = u.searchParams.get('dir')!;
      if (!dirs.has(dir)) return { status: 200, body: JSON.stringify({ errno: -9 }) };
      const pre = dir === '/' ? '/' : dir + '/';
      const list = [...dirs].filter((d) => d !== '/' && d.startsWith(pre) && !d.slice(pre.length).includes('/'))
        .map((d) => ({ path: d, server_filename: d.slice(pre.length), isdir: 1 }));
      return ok({ list });
    }
    const m = u.searchParams.get('method');
    if (u.pathname === '/rest/2.0/xpan/file' && m === 'create' && req.form?.isdir === '1') { dirs.add(req.form.path); return ok({ path: req.form.path }); }
    if (u.pathname === '/rest/2.0/xpan/file' && m === 'precreate') {
      expect(u.searchParams.get('bdstoken')).toBe('BD1');
      if (opts.rapid) return ok({ return_type: 2 });
      const n = JSON.parse(req.form!.block_list).length;
      const id = 'U' + uploads.size;
      uploads.set(id, { path: req.form!.path, parts: new Set() });
      return ok({ uploadid: id, return_type: 1, block_list: Array.from({ length: n }, (_, i) => i) });
    }
    if (u.host === 'up.1024terabox.com' && u.pathname === '/rest/2.0/pcs/superfile2') {
      const up = uploads.get(u.searchParams.get('uploadid')!)!;
      up.parts.add(Number(u.searchParams.get('partseq')));
      return { status: 200, body: JSON.stringify({ md5: createHash('md5').update(req.file!.bytes).digest('hex') }) };
    }
    if (u.pathname === '/rest/2.0/xpan/file' && m === 'create') {
      const up = uploads.get(req.form!.uploadid)!;
      expect(up.parts.size).toBe(JSON.parse(req.form!.block_list).length);
      files.set(req.form!.path, Number(req.form!.size));
      return ok({ path: req.form!.path });
    }
    return { status: 404, body: 'not found' };
  };
  return { http, dirs, files, calls };
}

describe('TeraBox', () => {
  it('lê ndus/jsToken/bdstoken de um "Copiar como cURL"', () => {
    const curl = `curl 'https://www.1024terabox.com/api/user/getinfo?app_id=250528&web=1&jsToken=AB%2BCD&bdstoken=xyz123&need_relation=0' -H 'cookie: browserid=1; lang=pt; ndus=Yabc-123_def; PANWEB=1' -H 'referer: https://www.1024terabox.com/main'`;
    expect(parseTeraboxCapture(curl)).toEqual({ ndus: 'Yabc-123_def', jsToken: 'AB+CD', bdstoken: 'xyz123', host: '1024terabox.com' });
    const cmd = `curl ^"https://www.terabox.com/api/user/getinfo?jsToken=J^&bdstoken=B^" -b ^"ndus=N1^; x=2^"`;
    expect(parseTeraboxCapture(cmd)).toMatchObject({ ndus: 'N1', jsToken: 'J', bdstoken: 'B', host: 'terabox.com' });
  });

  it('divide em blocos de 4 MB com md5 de cada um', () => {
    const b = new Uint8Array(TB_CHUNK + 10).map((_, i) => i % 251);
    const md5s = blockMd5s(b);
    expect(md5s).toHaveLength(2);
    expect(md5s[1]).toBe(createHash('md5').update(b.subarray(TB_CHUNK)).digest('hex'));
  });

  it('confere a conta e o espaço', async () => {
    const s = fakeServer();
    const r = await new TeraboxClient(creds, s.http).account();
    expect(r.name).toBe('igreja');
    expect(r.totalGB).toBe(1024);
  });

  it('cria a pasta do culto e envia as fotos (inclusive arquivo com 2 blocos)', async () => {
    const s = fakeServer();
    const progress: number[] = [];
    const big = new Uint8Array(TB_CHUNK * 2 - 5);
    const r = await new TeraboxClient(creds, s.http).uploadFolder('2026-12-20 Culto: manhã', [
      { name: 'a.jpg', bytes: new Uint8Array([1, 2, 3]) },
      { name: 'b.jpg', bytes: big },
    ], (p) => progress.push(p.bytesSent));
    expect(r.dir).toBe('/Fotos IBM/2026-12-20 Culto- manhã');
    expect(s.dirs.has('/Fotos IBM')).toBe(true);
    expect([...s.files.keys()]).toEqual(['/Fotos IBM/2026-12-20 Culto- manhã/a.jpg', '/Fotos IBM/2026-12-20 Culto- manhã/b.jpg']);
    expect(progress.at(-1)).toBe(3 + big.byteLength);
    // segunda vez não recria pastas que já existem
    const before = s.calls.filter((c) => c.form?.isdir === '1').length;
    await new TeraboxClient(creds, s.http).uploadFolder('2026-12-20 Culto: manhã', [{ name: 'c.jpg', bytes: new Uint8Array([9]) }]);
    expect(s.calls.filter((c) => c.form?.isdir === '1').length).toBe(before);
  });

  it('aceita "envio instantâneo" (arquivo que o TeraBox já tem)', async () => {
    const s = fakeServer({ rapid: true });
    await new TeraboxClient(creds, s.http).uploadFile('/x.jpg', new Uint8Array([1]));
    expect(s.calls.some((c) => c.url.includes('superfile2'))).toBe(false);
  });

  it('explica quando a sessão expirou', async () => {
    const s = fakeServer({ auth: false });
    await expect(new TeraboxClient(creds, s.http).account()).rejects.toThrow(/expirada/);
    await expect(new TeraboxClient(creds, s.http).account()).rejects.toBeInstanceOf(TeraboxError);
  });

  it('repete quando a rede falha', async () => {
    const s = fakeServer();
    let fails = 2;
    const flaky = async (r: TbRequest) => { if (fails-- > 0) throw new Error('rede'); return s.http(r); };
    expect((await new TeraboxClient(creds, flaky).account()).name).toBe('igreja');
  });
});

describe('extractTeraboxTokens (janela de login sem DevTools)', () => {
  it('acha jsToken em fn("…") codificado e o bdstoken', async () => {
    const { extractTeraboxTokens } = await import('../src/terabox');
    const html = '<script>var templateData={"bdstoken":"0123456789abcdef0123456789abcdef"};window.jsToken=decodeURIComponent("%28function%28%29%7Bfn%28%22ABCDEF0123456789ABCDEF0123456789%22%29%7D%29");</script>';
    expect(extractTeraboxTokens(html)).toEqual({ jsToken: 'ABCDEF0123456789ABCDEF0123456789', bdstoken: '0123456789abcdef0123456789abcdef' });
  });
  it('prefere as variáveis lidas da página e ignora lixo', async () => {
    const { extractTeraboxTokens } = await import('../src/terabox');
    expect(extractTeraboxTokens('', { js: 'XYZ0123456789XYZ01', bd: 'abc' })).toEqual({ jsToken: 'XYZ0123456789XYZ01' });
    expect(extractTeraboxTokens('<html>nada aqui</html>')).toEqual({});
  });
});
