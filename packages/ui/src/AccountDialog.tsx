import { useState } from 'react';
import { KeyRound, Loader2, LogOut } from 'lucide-react';
import { authActions, useAuth } from '@ibm/data';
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
        <Button className="w-full justify-center" onClick={() => { onClose(); void authActions.signOut(); }}><LogOut size={15} /> Sair</Button>
      </div>
    </Dialog>
  );
}
