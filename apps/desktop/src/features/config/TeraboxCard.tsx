import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ClipboardPaste, HardDriveUpload, LogIn, Loader2, LogOut, PlugZap } from 'lucide-react';
import { extractTeraboxTokens, fetchTeraboxTokens, loadTeraboxCreds, parseTeraboxCapture, saveTeraboxCreds, TERABOX_DEFAULTS, TeraboxClient, useStudio, type TeraboxCreds } from '@ibm/data';
import { Badge, Button, Card, Field, Input, SectionTitle } from '@ibm/ui';
import { isTauri, openExternal, tbLoginClose, tbLoginOpen, tbLoginPoll, teraboxHttp } from '../../lib/platform';

const mask = (v?: string) => (!v ? '—' : v.length <= 8 ? '••••' : `${v.slice(0, 4)}••••${v.slice(-4)}`);

/**
 * Liga o TeraBox da igreja usando a própria sessão do site (cookie ndus + jsToken + bdstoken).
 * Fica salvo só neste computador. Não pedimos a senha da conta.
 */
export function TeraboxCard() {
  const s = useStudio((x) => x);
  const [creds, setCreds] = useState<Partial<TeraboxCreds>>(() => loadTeraboxCreds() ?? { ...TERABOX_DEFAULTS });
  const [paste, setPaste] = useState('');
  const [manual, setManual] = useState(false);
  const [pasteMode, setPasteMode] = useState(false);
  const [login, setLogin] = useState<{ k: 'off' | 'waiting' | 'found'; msg?: string }>({ k: 'off' });
  const pollT = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopPoll = () => { if (pollT.current) clearInterval(pollT.current); pollT.current = null; };
  useEffect(() => stopPoll, []);
  const [state, setState] = useState<{ k: 'idle' | 'testing' | 'ok' | 'err'; msg?: string }>({ k: 'idle' });
  const connected = s.settings.terabox.connected && !!loadTeraboxCreds();
  const complete = !!(creds.ndus && creds.jsToken && creds.bdstoken && creds.host && creds.uploadHost && creds.root);
  const set = (p: Partial<TeraboxCreds>) => { setCreds((c) => ({ ...c, ...p })); setState({ k: 'idle' }); };

  const onPaste = (text: string) => {
    setPaste(text);
    const got = parseTeraboxCapture(text);
    set(got);
    if (Object.keys(got).length === 0 && text.trim()) setState({ k: 'err', msg: 'Não encontrei ndus/jsToken/bdstoken nesse texto. Confira se copiou a requisição "getinfo".' });
  };

  /**
   * Jeito novo (sem F12): abre o TeraBox numa janela do próprio app; a pessoa entra na conta da igreja
   * e o app lê a sessão sozinho. A janela fecha quando terminar.
   */
  const loginWindow = async () => {
    const host = creds.host || TERABOX_DEFAULTS.host;
    try { await tbLoginOpen(host); } catch (e) { setLogin({ k: 'off', msg: `Não consegui abrir a janela: ${(e as Error).message}` }); return; }
    setLogin({ k: 'waiting' });
    stopPoll();
    let busy = false, tries = 0;
    pollT.current = setInterval(async () => {
      if (busy) return; busy = true;
      try {
        const st = await tbLoginPoll();
        if (!st.open) { stopPoll(); setLogin((l) => (l.k === 'found' ? l : { k: 'off', msg: 'A janela do TeraBox foi fechada antes de terminar.' })); return; }
        if (!st.ndus || !st.host) return; // ainda não entrou
        let page: { html?: string; js?: string; bd?: string } = {};
        try { page = JSON.parse(st.page ?? '{}'); } catch { /* segue com o plano B */ }
        let tok = extractTeraboxTokens(page.html ?? '', { js: page.js, bd: page.bd });
        if (!tok.jsToken || !tok.bdstoken) tok = { ...await fetchTeraboxTokens(teraboxHttp, st.host, st.ndus).catch(() => ({})), ...Object.fromEntries(Object.entries(tok).filter(([, v]) => v)) };
        if (!tok.jsToken || !tok.bdstoken) {
          // logado, mas a página ainda não carregou os tokens: tenta mais um pouco
          if (++tries > 15) { stopPoll(); setLogin({ k: 'off', msg: 'Entrou na conta, mas não achei o jsToken/bdstoken na página (o TeraBox pode ter mudado). Use o modo avançado abaixo.' }); set({ ndus: st.ndus, host: st.host }); setPasteMode(true); }
          return;
        }
        stopPoll();
        const next = { ...creds, ndus: st.ndus, host: st.host, jsToken: tok.jsToken, bdstoken: tok.bdstoken };
        setCreds(next);
        setLogin({ k: 'found', msg: 'Sessão encontrada. Testando…' });
        void tbLoginClose();
        void test(next);
      } catch (e) { stopPoll(); setLogin({ k: 'off', msg: (e as Error).message }); } finally { busy = false; }
    }, 2000);
  };

  const test = async (override?: Partial<TeraboxCreds>) => {
    const cr = override ?? creds;
    if (!(cr.ndus && cr.jsToken && cr.bdstoken && cr.host && cr.uploadHost && cr.root)) return;
    setState({ k: 'testing' });
    try {
      const c = { ...(cr as TeraboxCreds), root: '/' + cr.root!.split('/').filter(Boolean).join('/') };
      const client = new TeraboxClient(c, teraboxHttp);
      const acc = await client.account();
      await client.ensureDir(c.root);
      saveTeraboxCreds(c);
      setCreds(c);
      setPaste('');
      s.updateSettings('terabox', { connected: true });
      const space = acc.totalGB ? ` · ${acc.usedGB!.toFixed(1)} de ${Math.round(acc.totalGB)} GB usados` : '';
      setState({ k: 'ok', msg: `Conectado como ${acc.name}${space}. Pasta ${c.root} pronta.` });
    } catch (e) {
      setState({ k: 'err', msg: (e as Error).message });
    }
  };

  const forget = () => {
    saveTeraboxCreds(null);
    s.updateSettings('terabox', { connected: false });
    setCreds({ ...TERABOX_DEFAULTS });
    setState({ k: 'idle' });
  };

  return (
    <Card className="anim-enter space-y-3 p-5">
      <SectionTitle right={<Badge tone={connected ? 'ok' : 'warn'}>{connected ? 'Conectado' : 'Não conectado'}</Badge>}>
        <span className="flex items-center gap-2 text-sm font-bold"><span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: 'color-mix(in oklab, var(--tab) 18%, transparent)', color: 'var(--tab)' }}><HardDriveUpload size={15} /></span>Nuvem de fotos (TeraBox)</span>
      </SectionTitle>

      {!isTauri() && <p className="rounded-lg bg-warn/10 p-2 text-[11px] text-warn">O envio ao TeraBox funciona só no IBM Studio instalado no computador (o TeraBox bloqueia chamadas vindas do navegador).</p>}

      {connected ? (
        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-2"><CheckCircle2 size={16} className="shrink-0 text-ok" /><span>Fotos vão para <b>{creds.root}</b>, uma pasta por culto.</span></div>
          <div className="text-[11px] text-muted">Sessão: ndus {mask(creds.ndus)} · servidor de envio {creds.uploadHost}. A sessão do TeraBox vence de tempos em tempos (ou quando você sai da conta no navegador); se o envio pedir, é só clicar em Entrar de novo.</div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void test()} disabled={state.k === 'testing'}>{state.k === 'testing' ? <Loader2 size={13} className="animate-spin" /> : <PlugZap size={13} />} Testar de novo</Button>
            <Button size="sm" onClick={() => { s.updateSettings('terabox', { connected: false }); }}><LogIn size={13} /> Entrar de novo</Button>
            <Button size="sm" variant="ghost" onClick={forget}><LogOut size={13} /> Esquecer conta</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-2 rounded-xl border border-accent/40 bg-accent/5 p-3">
            <div className="text-sm font-semibold">Jeito fácil (sem F12)</div>
            <ol className="list-decimal space-y-0.5 pl-4 text-[12px] text-muted">
              <li>Clique em <b>Entrar no TeraBox</b>: abre uma janela do próprio IBM Studio com o site.</li>
              <li>Entre na conta da igreja normalmente (e-mail/senha ou Google).</li>
              <li>Pronto: o app pega a sessão sozinho, fecha a janela e testa.</li>
            </ol>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" disabled={!isTauri() || login.k === 'waiting'} onClick={() => void loginWindow()}>
                {login.k === 'waiting' ? <Loader2 size={14} className="animate-spin" /> : <LogIn size={14} />} {login.k === 'waiting' ? 'Esperando você entrar na conta…' : 'Entrar no TeraBox'}
              </Button>
              {login.k === 'waiting' && <Button size="sm" variant="ghost" onClick={() => { stopPoll(); void tbLoginClose(); setLogin({ k: 'off' }); }}>Cancelar</Button>}
            </div>
            {login.msg && <p className={`text-[12px] ${login.k === 'found' ? 'text-ok' : 'text-warn'}`}>{login.msg}</p>}
          </div>
          <button className="text-[11px] text-muted underline" onClick={() => setPasteMode((m) => !m)}>{pasteMode ? 'Ocultar o jeito antigo' : 'Jeito antigo: colar do navegador (F12)'}</button>
          {pasteMode && <>
          <ol className="list-decimal space-y-1 pl-4 text-[12px] text-muted">
              <li>Entre na conta da igreja em <button className="text-accent underline" onClick={() => openExternal(`https://www.${creds.host || TERABOX_DEFAULTS.host}/main`)}>{creds.host || TERABOX_DEFAULTS.host}</button> no Chrome ou Edge.</li>
              <li>Aperte <b>F12</b> › aba <b>Rede</b> (Network) › recarregue a página (F5).</li>
              <li>No filtro, digite <b>getinfo</b>. Clique com o botão direito na linha › <b>Copiar</b> › <b>Copiar como cURL</b> (bash ou cmd).</li>
              <li>Cole aqui embaixo e clique em <b>Conectar</b>.</li>
            </ol>
            <textarea value={paste} onChange={(e) => onPaste(e.target.value)} rows={3} spellCheck={false}
              placeholder="curl 'https://www.1024terabox.com/api/user/getinfo?...jsToken=...&bdstoken=...' -H 'cookie: ...ndus=...'"
              className="w-full rounded-lg border border-line bg-surface-2 p-2 font-mono text-[11px] outline-none focus:border-accent" />
            <div className="grid grid-cols-3 gap-2 text-[11px]">
              {(['ndus', 'jsToken', 'bdstoken'] as const).map((k) => (
                <div key={k} className={`rounded-md border p-1.5 ${creds[k] ? 'border-ok/40 text-fg' : 'border-line text-muted'}`}>{k}: <span className="font-mono">{mask(creds[k])}</span></div>
              ))}
            </div>
          </>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Pasta da igreja no TeraBox" hint="Cada culto vira uma subpasta aqui"><Input value={creds.root ?? ''} onChange={(e) => set({ root: e.target.value })} placeholder="/Fotos IBM" /></Field>
            <Field label="Site da conta"><Input value={creds.host ?? ''} onChange={(e) => set({ host: e.target.value.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '') })} /></Field>
          </div>
          <button className="text-[11px] text-muted underline" onClick={() => setManual((m) => !m)}>{manual ? 'Ocultar' : 'Avançado: preencher à mão / servidor de envio'}</button>
          {manual && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="ndus (cookie)"><Input type="password" value={creds.ndus ?? ''} onChange={(e) => set({ ndus: e.target.value.trim() })} /></Field>
              <Field label="jsToken"><Input type="password" value={creds.jsToken ?? ''} onChange={(e) => set({ jsToken: e.target.value.trim() })} /></Field>
              <Field label="bdstoken"><Input type="password" value={creds.bdstoken ?? ''} onChange={(e) => set({ bdstoken: e.target.value.trim() })} /></Field>
              <Field label="Servidor de envio" hint="Se o envio falhar, tente dm-c-all.terabox.com"><Input value={creds.uploadHost ?? ''} onChange={(e) => set({ uploadHost: e.target.value.trim() })} /></Field>
            </div>
          )}
          <div className="flex items-center gap-2">
            <Button variant="primary" disabled={!complete || state.k === 'testing' || !isTauri()} onClick={() => void test()}>
              {state.k === 'testing' ? <Loader2 size={14} className="animate-spin" /> : <PlugZap size={14} />} Conectar e testar
            </Button>
            <span className="text-[11px] text-muted">Fica salvo só neste computador. Não pedimos a senha.</span>
          </div>
        </>
      )}
      {state.msg && <p className={`text-[12px] ${state.k === 'ok' ? 'text-ok' : 'text-danger'}`}>{state.msg}</p>}
    </Card>
  );
}
