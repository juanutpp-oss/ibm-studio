import { useEffect, useState } from 'react';
import { Copy, KeyRound, Loader2, LogOut, Share2, Ticket } from 'lucide-react';
import { authActions, currentUser, fetchInviteCode, useAuth, useStudio } from '@ibm/data';
import { useAccess } from './access';
import { TelegramConnect } from './Integrations';

/** Código de convite do dia (Pastor, Admin e líderes) — a pessoa usa ao criar a conta. */
export function InviteCodeCard() {
  const access = useAccess();
  const can = access.supreme || access.leads.length > 0;
  const [code, setCode] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (can) fetchInviteCode().then((r) => setCode(r.code)).catch((e) => setErr((e as Error).message)); }, [can]);
  if (!can) return null;
  const site = 'https://juanutpp-oss.github.io/ibm-studio/';
  const text = `Convite para a equipe da Igreja Batista Memorial no IBM Studio: entre em ${site}, toque em "Primeira vez aqui? Tenho um código de convite" e use o código ${code}. Vale hoje e mais 2 dias.`;
  return (
    <div className="space-y-2 rounded-xl border border-accent/40 bg-accent/5 p-3">
      <div className="flex items-center gap-2 text-sm font-semibold"><Ticket size={16} /> Código de convite de hoje</div>
      {code ? <div className="text-center font-mono text-3xl font-bold tracking-[0.35em]" aria-label="Código de convite">{code}</div>
        : err ? <p className={err.includes('nuvem conectada') ? 'text-xs text-muted' : 'text-xs text-danger'}>{err.includes('nuvem conectada') ? 'No modo demonstração o código não aparece — ele vem da nuvem.' : err.includes('invite_code') || err.includes('function') ? 'Rode o SQL 0008 no Supabase para ativar o código de convite.' : err}</p>
          : <Loader2 size={16} className="mx-auto animate-spin" />}
      <p className="text-[11px] text-muted">Muda todo dia (meia-noite, horário de Brasília) e vale por 3 dias, para dar tempo de confirmar o e-mail. Quem entrar com ele escolhe a área e as funções e fica aguardando a aprovação do líder da área (ou do Pastor).</p>
      {code && (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => { void navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}><Copy size={13} /> {copied ? 'Copiado!' : 'Copiar convite'}</Button>
          <Button size="sm" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')}><Share2 size={13} /> WhatsApp</Button>
        </div>
      )}
    </div>
  );
}
import { Button, Dialog, Field, Input } from './primitives';

/** "Minha conta": troca de senha para quem já está logado (não depende de link por e-mail) e Sair. */
export function AccountDialog({ open, onClose, name }: { open: boolean; onClose: () => void; name?: string }) {
  const email = useAuth((s) => s.email);
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const mismatch = password2.length > 0 && password !== password2;

  const save = async () => {
    setBusy(true); setMsg(null);
    const error = await authActions.changePassword(password);
    setBusy(false);
    if (error) setMsg({ ok: false, text: error });
    else { setMsg({ ok: true, text: 'Senha alterada. Use esta senha para entrar no app instalado e em outros aparelhos.' }); setPassword(''); setPassword2(''); }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Minha conta">
      <div className="space-y-4">
        <div className="text-sm">
          {name && <div className="font-semibold">{name}</div>}
          <div className="text-xs text-muted">Conectado como {email ?? '—'}</div>
        </div>
        <InviteCodeCard />
        <TelegramConnect />
        <div className="space-y-3 rounded-xl border border-line p-3">
          <div className="flex items-center gap-2 text-sm font-semibold"><KeyRound size={16} /> Trocar senha</div>
          <Field label="Nova senha" hint="Mínimo de 6 caracteres."><Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <Field label="Repita a nova senha"><Input type="password" autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} /></Field>
          {mismatch && <p className="text-xs text-danger">As senhas não são iguais.</p>}
          <Button variant="primary" className="w-full justify-center" disabled={busy || password.length < 6 || password !== password2} onClick={() => void save()}>
            {busy && <Loader2 size={15} className="animate-spin" />} Salvar nova senha
          </Button>
          {msg && <p role={msg.ok ? undefined : 'alert'} className={msg.ok ? 'rounded-lg bg-ok/10 px-3 py-2 text-xs text-ok' : 'rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger'}>{msg.text}</p>}
        </div>
        <Button className="w-full justify-center" onClick={() => { if (!confirm('Sair da sua conta neste aparelho?')) return; onClose(); void authActions.signOut(); }}><LogOut size={15} /> Sair</Button>
      </div>
    </Dialog>
  );
}
