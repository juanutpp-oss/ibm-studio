import { useEffect, useState } from 'react';
import { CheckCircle2, FolderOpen, KeyRound, Send } from 'lucide-react';
import {
  currentUser, driveFolderId, loadAppConfig, sendTelegramPoll, setAppConfig, setupTelegramBot, telegramConnectLink, telegramUnlink,
  useAppConfig, useAuth, useStudio,
} from '@ibm/data';
import type { ID } from '@ibm/core';
import { Badge, Button, Card, Field, Input, SectionTitle } from './primitives';
import { openExternal } from './external';
import { cn } from './cn';

function useConfigLoaded() {
  const loaded = useAppConfig((c) => c.loaded);
  useEffect(() => { if (!loaded) void loadAppConfig(); }, [loaded]);
}

/** Ligar/desligar a conta do Telegram (menu da conta). */
export function TelegramConnect({ className }: { className?: string }) {
  useConfigLoaded();
  const me = useStudio(currentUser);
  const bot = useAppConfig((c) => c.values.telegram_bot_username);
  const demo = useAuth((a) => a.status) === 'demo';
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const connect = async () => {
    setBusy(true); setMsg(null);
    try {
      const link = await telegramConnectLink();
      openExternal(link);
      setMsg('Abrimos o Telegram: toque em "Iniciar" na conversa com o bot. O link vale 30 minutos e funciona uma vez.');
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className={cn('space-y-1.5 rounded-xl border border-line p-3', className)}>
      <div className="flex items-center gap-2 text-sm font-semibold"><Send size={14} className="text-sky-400" /> Telegram</div>
      {me.telegram_id ? (
        <div className="flex items-center gap-2 text-xs">
          <Badge tone="ok"><CheckCircle2 size={11} /> Ligado{me.telegram_username ? ` · @${me.telegram_username}` : ''}</Badge>
          <Button size="sm" variant="ghost" onClick={() => { if (confirm('Desligar sua conta do Telegram? Seus votos nas enquetes deixam de entrar no app.')) void telegramUnlink().catch((e) => setMsg((e as Error).message)); }}>Desligar</Button>
        </div>
      ) : (
        <>
          <p className="text-[11px] text-muted">Ligue sua conta para que seu voto na enquete de escala do grupo entre direto no app.</p>
          <Button size="sm" variant="primary" disabled={busy || demo || !bot} onClick={() => void connect()}><Send size={13} /> Conectar Telegram</Button>
          {demo && <p className="text-[11px] text-muted">Disponível só com login na nuvem.</p>}
          {!demo && !bot && <p className="text-[11px] text-muted">O bot ainda não foi ativado pelo Pastor/Admin.</p>}
        </>
      )}
      {msg && <p className="text-[11px] text-muted">{msg}</p>}
    </div>
  );
}

/** Botão "Enviar enquete no Telegram" de um culto (líderes, Pastor, Admin). */
export function TelegramPollButton({ eventId, sent }: { eventId: ID; sent?: boolean }) {
  useConfigLoaded();
  const group = useAppConfig((c) => c.values.telegram_group_chat_id);
  const demo = useAuth((a) => a.status) === 'demo';
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (demo || !group) return null;
  const send = async () => {
    if (sent && !confirm('Já foi enviada uma enquete deste culto no Telegram. Enviar outra?')) return;
    setBusy(true);
    const r = await sendTelegramPoll(eventId);
    setMsg(r.message); setBusy(false);
    setTimeout(() => setMsg(null), 6000);
  };
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void send()} title="Manda a enquete “Vou estar / Não posso ir” no grupo do Telegram"><Send size={13} className="text-sky-400" /> {busy ? 'Enviando…' : sent ? 'Reenviar no Telegram' : 'Enquete no Telegram'}</Button>
      {msg && <span className="text-[11px] text-muted">{msg}</span>}
    </span>
  );
}

const iconBox = (icon: React.ReactNode) => <span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: 'color-mix(in oklab, var(--tab) 18%, transparent)', color: 'var(--tab)' }}>{icon}</span>;

/** Ajustes (Pastor/Admin): Drive de Cifras e bot do Telegram. */
export function IntegrationsSettings() {
  useConfigLoaded();
  const cfg = useAppConfig((c) => c);
  const demo = useAuth((a) => a.status) === 'demo';
  const [folder, setFolder] = useState('');
  const [msg, setMsg] = useState<{ drive?: string; tg?: string }>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { setFolder(cfg.values.drive_folder_url ?? ''); }, [cfg.values.drive_folder_url]);
  const saveDrive = async () => {
    try {
      await setAppConfig('drive_folder_url', folder.trim());
      localStorage.setItem('ibm.cifras.drive', folder.trim());
      setMsg({ drive: 'Salvo.' });
    } catch (e) { setMsg({ drive: (e as Error).message }); }
  };
  const setup = async () => {
    setBusy(true);
    const r = await setupTelegramBot();
    setMsg({ tg: r.message }); setBusy(false);
  };
  const v = cfg.values;
  return (
    <>
      <Card className="anim-enter space-y-3 p-5">
        <SectionTitle right={<Badge tone={driveFolderId(v.drive_folder_url ?? '') ? 'ok' : 'warn'}>{driveFolderId(v.drive_folder_url ?? '') ? 'Pasta definida' : 'Sem pasta'}</Badge>}>
          <span className="flex items-center gap-2 text-sm font-bold">{iconBox(<FolderOpen size={15} />)}Drive de Cifras</span>
        </SectionTitle>
        {cfg.error && <p className="text-xs text-warn">{cfg.error}</p>}
        <Field label="Link da pasta (qualquer pessoa com o link)"><Input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="https://drive.google.com/drive/folders/..." /></Field>
        <ol className="list-decimal space-y-0.5 pl-4 text-[11px] text-muted">
          <li>No Google Drive, clique com o botão direito na pasta › Compartilhar › “Qualquer pessoa com o link” (Leitor).</li>
          <li>Copie o link e cole aqui. Todos os aparelhos passam a ver a mesma pasta.</li>
          <li>Não usa a API do Google nem chave paga: a lista vem do próprio Drive.</li>
        </ol>
        <div className="flex items-center gap-2">
          <Button variant="primary" disabled={!!folder && !driveFolderId(folder)} onClick={() => void saveDrive()}>Salvar</Button>
          {msg.drive && <span className="text-xs text-muted">{msg.drive}</span>}
        </div>
      </Card>

      <Card className="anim-enter space-y-3 p-5">
        <SectionTitle right={<Badge tone={v.telegram_bot_username && v.telegram_group_chat_id ? 'ok' : 'warn'}>{v.telegram_bot_username ? (v.telegram_group_chat_id ? 'Pronto' : 'Falta o grupo') : 'Desligado'}</Badge>}>
          <span className="flex items-center gap-2 text-sm font-bold">{iconBox(<Send size={15} />)}Bot do Telegram (enquetes de escala)</span>
        </SectionTitle>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-surface-2 px-3 py-2"><div className="text-muted">Bot</div><div className="font-semibold">{v.telegram_bot_username ? `@${v.telegram_bot_username}` : '—'}</div></div>
          <div className="rounded-lg bg-surface-2 px-3 py-2"><div className="text-muted">Grupo das escalas</div><div className="truncate font-semibold">{v.telegram_group_title || (v.telegram_group_chat_id ? 'definido' : '—')}</div></div>
        </div>
        <ol className="list-decimal space-y-0.5 pl-4 text-[11px] text-muted">
          <li>No Telegram, fale com <b>@BotFather</b> › /newbot e copie o token (não mande o token para ninguém, nem no chat).</li>
          <li>No painel do Supabase › Edge Functions, publique a função <b>telegram</b> e salve os secrets <b>TELEGRAM_BOT_TOKEN</b> e <b>TELEGRAM_WEBHOOK_SECRET</b> (passo a passo em docs/TELEGRAM.md).</li>
          <li>Clique em <b>Ativar bot</b> aqui embaixo.</li>
          <li>Conecte o seu Telegram (menu do seu nome), adicione o bot ao grupo e mande <b>/vincular</b> no grupo.</li>
        </ol>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" disabled={busy || demo} onClick={() => void setup()}><KeyRound size={13} /> {busy ? 'Ativando…' : v.telegram_bot_username ? 'Reativar bot' : 'Ativar bot'}</Button>
          {demo && <span className="text-xs text-muted">Precisa do login na nuvem.</span>}
          {msg.tg && <span className="text-xs text-muted">{msg.tg}</span>}
        </div>
        <TelegramConnect />
      </Card>
    </>
  );
}
