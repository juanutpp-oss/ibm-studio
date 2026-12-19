import { useState } from 'react';
import { CheckCircle2, ClipboardPaste, HardDriveUpload, Loader2, LogOut, PlugZap } from 'lucide-react';
import { loadTeraboxCreds, parseTeraboxCapture, saveTeraboxCreds, TERABOX_DEFAULTS, TeraboxClient, useStudio, type TeraboxCreds } from '@ibm/data';
import { Badge, Button, Card, Field, Input, SectionTitle } from '@ibm/ui';
import { isTauri, openExternal, teraboxHttp } from '../../lib/platform';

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

  const test = async () => {
    if (!complete) return;
    setState({ k: 'testing' });
    try {
      const c = { ...(creds as TeraboxCreds), root: '/' + creds.root!.split('/').filter(Boolean).join('/') };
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
          <div className="text-[11px] text-muted">Sessão: ndus {mask(creds.ndus)} · servidor de envio {creds.uploadHost}. A sessão do TeraBox vence de tempos em tempos (ou quando você sai da conta no navegador); se o envio pedir, é só colar de novo.</div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={test} disabled={state.k === 'testing'}>{state.k === 'testing' ? <Loader2 size={13} className="animate-spin" /> : <PlugZap size={13} />} Testar de novo</Button>
            <Button size="sm" onClick={() => { s.updateSettings('terabox', { connected: false }); }}><ClipboardPaste size={13} /> Colar nova sessão</Button>
            <Button size="sm" variant="ghost" onClick={forget}><LogOut size={13} /> Esquecer conta</Button>
          </div>
        </div>
      ) : (
        <>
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
            <Button variant="primary" disabled={!complete || state.k === 'testing' || !isTauri()} onClick={test}>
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
