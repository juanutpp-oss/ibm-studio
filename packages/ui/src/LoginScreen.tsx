import { useEffect, useState, type ReactNode } from 'react';
import { KeyRound, Loader2, LogOut, Mail, RefreshCw, ShieldAlert, Ticket } from 'lucide-react';
import { authActions, checkInviteCode, fetchPublicPositions, useAuth, type JoinData, type PublicPosition } from '@ibm/data';
import { cn } from './cn';
import { Button, Card, Field, Input } from './primitives';
import { LogoMark } from './Logo';

type Mode = 'entrar' | 'criar' | 'esqueci';

const EMPTY_JOIN: JoinData = { name: '', phone: '', code: '', positionIds: [] };
const joinReady = (j: JoinData) => j.name.trim().length >= 2 && j.phone.replace(/\D/g, '').length >= 10 && j.code.trim().length === 6;

/** Nome, WhatsApp, código de convite e funções (Louvor primeiro). */
function JoinFields({ value, onChange }: { value: JoinData; onChange: (v: JoinData) => void }) {
  const [positions, setPositions] = useState<PublicPosition[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => { fetchPublicPositions().then(setPositions).catch((e) => setErr((e as Error).message)); }, []);
  const set = (p: Partial<JoinData>) => onChange({ ...value, ...p });
  const groups = [...new Set(positions.map((p) => p.ministry_name))].sort((a, b) => (a === 'Louvor' ? -1 : b === 'Louvor' ? 1 : a.localeCompare(b)));
  const toggle = (id: string) => set({ positionIds: value.positionIds.includes(id) ? value.positionIds.filter((x) => x !== id) : [...value.positionIds, id] });
  return (
    <>
      <Field label="Seu nome"><Input required autoComplete="name" value={value.name} onChange={(e) => set({ name: e.target.value })} placeholder="Nome e sobrenome" /></Field>
      <Field label="WhatsApp (com DDD)"><Input required type="tel" autoComplete="tel" value={value.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="22 99999-0000" /></Field>
      <Field label="Código de convite" hint="Peça ao Pastor ou ao Líder: o código muda todo dia.">
        <div className="relative"><Ticket size={14} className="absolute top-2.5 left-2.5 text-muted" />
          <Input required className="pl-8 font-mono tracking-[0.3em] uppercase" maxLength={6} value={value.code} onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} placeholder="ABC234" aria-label="Código de convite" />
        </div>
      </Field>
      <div>
        <div className="mb-1 text-xs font-medium text-muted">O que você faz no ministério? <span className="font-normal">(escolha uma ou mais)</span></div>
        {err && <p className="text-[11px] text-danger">{err}</p>}
        {groups.map((g) => (
          <div key={g} className="mb-1.5">
            <div className="mb-1 text-[10px] font-semibold tracking-wide text-muted uppercase">{g}</div>
            <div className="flex flex-wrap gap-1">
              {positions.filter((p) => p.ministry_name === g).map((p) => (
                <button type="button" key={p.id} onClick={() => toggle(p.id)} aria-pressed={value.positionIds.includes(p.id)}
                  className={cn('rounded-full border px-2.5 py-1 text-xs', value.positionIds.includes(p.id) ? 'border-accent bg-accent/15 text-fg' : 'border-line text-muted hover:text-fg')}>{p.name}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/** Tela de login real (Supabase Auth): e-mail/senha, Google, criar conta e recuperar senha. */
export function LoginScreen({ showGoogle = true, subtitle, footer }: { showGoogle?: boolean; subtitle?: ReactNode; footer?: ReactNode }) {
  const { status, email: sessionEmail, error, info } = useAuth();
  const [mode, setMode] = useState<Mode>('entrar');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [join, setJoin] = useState<JoinData>(EMPTY_JOIN);
  const [joinErr, setJoinErr] = useState('');

  const act = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  const shell = (children: ReactNode) => (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col gap-5">
        <div className="flex flex-col items-center gap-2 text-center">
          <LogoMark size={56} />
          <h1 className="text-2xl font-bold">IBM Studio</h1>
          <p className="text-sm text-muted">{subtitle ?? <>Ministério de Mídia, Som e Louvor<br />Igreja Batista Memorial · Nova Friburgo</>}</p>
        </div>
        {children}
        {footer}
      </div>
    </div>
  );
  const messages = (
    <>
      {error && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>}
      {info && <p className="rounded-lg bg-ok/10 px-3 py-2 text-xs text-ok">{info}</p>}
    </>
  );

  if (status === 'loading') {
    return shell(<div className="flex items-center justify-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Conectando à nuvem...</div>);
  }

  if (status === 'no_profile') {
    return shell(
      <Card className="space-y-3 p-4 text-sm">
        <div className="flex items-center gap-2 font-semibold text-warn"><ShieldAlert size={18} /> Falta só o código de convite</div>
        <p className="text-xs">A conta <b>{sessionEmail}</b> entrou, mas ainda não faz parte da equipe. Preencha com o <b>código de hoje</b> (peça ao Pastor ou ao Líder) para entrar.</p>
        <JoinFields value={join} onChange={setJoin} />
        {joinErr && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">{joinErr}</p>}
        <Button variant="primary" className="w-full justify-center" disabled={busy || !joinReady(join)}
          onClick={() => act(async () => setJoinErr((await authActions.joinWithCode(join)) ?? ''))}><Ticket size={14} /> Entrar na equipe</Button>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(authActions.retryProfile)}><RefreshCw size={13} /> Verificar de novo</Button>
          <Button size="sm" variant="ghost" onClick={() => act(authActions.signOut)}><LogOut size={13} /> Sair</Button>
        </div>
        {messages}
      </Card>,
    );
  }

  if (status === 'password_recovery') {
    const mismatch = password2.length > 0 && password !== password2;
    return shell(
      <Card className="space-y-3 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold"><KeyRound size={16} /> Criar nova senha</div>
        <Field label="Nova senha"><Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Field label="Repita a nova senha"><Input type="password" autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} /></Field>
        {mismatch && <p className="text-xs text-danger">As senhas não são iguais.</p>}
        <Button variant="primary" className="w-full justify-center" disabled={busy || password.length < 6 || password !== password2} onClick={() => act(() => authActions.updatePassword(password))}>Salvar nova senha</Button>
        {messages}
      </Card>,
    );
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'entrar') void act(() => authActions.signIn(email, password));
    else if (mode === 'criar') void act(async () => {
      setJoinErr('');
      if (!joinReady(join)) return setJoinErr('Preencha nome, WhatsApp e o código de 6 caracteres.');
      if (!join.positionIds.length) return setJoinErr('Escolha pelo menos uma função.');
      if (!(await checkInviteCode(join.code))) return setJoinErr('Código de convite inválido ou vencido. Peça o código de hoje ao Pastor ou ao Líder.');
      await authActions.signUp(email, password, join);
    });
    else void act(() => authActions.resetPassword(email));
  };

  return shell(
    <Card className="space-y-3 p-4">
      <form onSubmit={submit} className="space-y-3">
        <Field label="E-mail"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu@email.com" /></Field>
        {mode === 'esqueci' && (
          <p className="text-xs text-muted">O link chega no seu e-mail e abre no navegador. Crie a nova senha lá e depois entre com ela aqui (no app instalado também).</p>
        )}
        {mode !== 'esqueci' && (
          <Field label="Senha" hint={mode === 'criar' ? 'Mínimo de 6 caracteres.' : undefined}>
            <Input type="password" autoComplete={mode === 'criar' ? 'new-password' : 'current-password'} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        )}
        {mode === 'criar' && <JoinFields value={join} onChange={setJoin} />}
        {mode === 'criar' && joinErr && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">{joinErr}</p>}
        <Button type="submit" variant="primary" className="w-full justify-center" disabled={busy}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />}
          {mode === 'entrar' ? 'Entrar' : mode === 'criar' ? 'Criar conta' : 'Enviar link de nova senha'}
        </Button>
      </form>
      {showGoogle && mode !== 'esqueci' && (
        <>
          <div className="flex items-center gap-2 text-[11px] text-muted"><span className="h-px flex-1 bg-line" />ou<span className="h-px flex-1 bg-line" /></div>
          <Button className="w-full justify-center" disabled={busy} onClick={() => act(authActions.signInWithGoogle)}><GoogleIcon /> Entrar com Google</Button>
        </>
      )}
      {messages}
      <div className="flex justify-between pt-1 text-xs">
        {mode === 'entrar'
          ? <><button className="text-accent hover:underline" onClick={() => setMode('criar')}>Primeiro acesso? Criar conta</button><button className="text-muted hover:text-fg" onClick={() => setMode('esqueci')}>Esqueci minha senha</button></>
          : <button className="text-accent hover:underline" onClick={() => setMode('entrar')}>← Voltar para “Entrar”</button>}
      </div>
    </Card>,
  );
}
