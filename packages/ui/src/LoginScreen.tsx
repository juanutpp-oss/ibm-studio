import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft, ArrowRight, Baby, Camera, Check, Crown, Eye, EyeOff, KeyRound, Lightbulb, Loader2, LogOut, Mail, MailCheck, Music, Phone, RefreshCw, ShieldAlert, SlidersVertical, Sparkles, Ticket, User, Users,
} from 'lucide-react';
import { authActions, checkInviteCode, fetchPublicPositions, useAuth, type JoinData, type PublicPosition } from '@ibm/data';
import { cn } from './cn';
import { Button, Card, Field, Input } from './primitives';
import { LogoMark } from './Logo';

type Mode = 'entrar' | 'criar' | 'esqueci';

const EMPTY_JOIN: JoinData = { name: '', phone: '', code: '', positionIds: [], leaderOf: [] };
const digits = (s: string) => s.replace(/\D/g, '');
/** (22) 99999-0000 enquanto a pessoa digita. */
function maskPhone(v: string) {
  const d = digits(v).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/* ---------- Código de convite em 6 casas ---------- */
function CodeInput({ value, onChange, invalid }: { value: string; onChange: (v: string) => void; invalid?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [focus, setFocus] = useState(false);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div className="relative" onClick={() => ref.current?.focus()}>
      <div className={cn('grid grid-cols-6 gap-2', invalid && 'animate-[ibm-shake_.4s]')}>
        {Array.from({ length: 6 }, (_, i) => {
          const ch = value[i];
          const active = focus && (i === value.length || (i === 5 && value.length === 6));
          return (
            <div key={i} className={cn('flex h-14 items-center justify-center rounded-xl border-2 bg-bg font-mono text-2xl font-bold transition-[border-color,transform] duration-200',
              invalid ? 'border-danger' : active ? 'border-accent' : ch ? 'border-accent/40' : 'border-line')}>
              {ch ? <span key={ch + i} className="anim-pop">{ch}</span> : active ? <span className="h-6 w-0.5 animate-pulse bg-accent" /> : null}
            </div>
          );
        })}
      </div>
      <input ref={ref} aria-label="Código de convite" autoComplete="one-time-code" inputMode="text" maxLength={6} value={value}
        onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        onChange={(e) => onChange(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
        className="absolute inset-0 h-full w-full cursor-text opacity-0" />
    </div>
  );
}

/* ---------- Áreas e funções do ministério ---------- */
const AREA_META: Record<string, { label: string; desc: string; icon: typeof Music }> = {
  min_louvor: { label: 'Louvor', desc: 'Ministro, vocal e instrumentos', icon: Music },
  min_midia: { label: 'Mídia', desc: 'Projeção (data show), transmissão e fotografia', icon: Camera },
  min_som: { label: 'Sonoplastia', desc: 'Mesa de som', icon: SlidersVertical },
  min_luz: { label: 'Iluminação', desc: 'Luzes do palco', icon: Lightbulb },
  min_infantil: { label: 'Ministério Infantil', desc: 'Professores e auxiliares das crianças', icon: Baby },
};
const areaLabel = (id: string, fallback: string) => AREA_META[id]?.label ?? fallback;
const AREA_ORDER = ['min_louvor', 'min_midia', 'min_som', 'min_luz', 'min_infantil'];

function usePublicPositions() {
  const [positions, setPositions] = useState<PublicPosition[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { fetchPublicPositions().then(setPositions).catch((e) => { setErr((e as Error).message); setPositions([]); }); }, []);
  const areas = positions ? [...new Map(positions.map((p) => [p.ministry_id, p.ministry_name])).entries()]
    .sort((a, b) => (AREA_ORDER.indexOf(a[0]) + 99) % 99 - (AREA_ORDER.indexOf(b[0]) + 99) % 99) : [];
  return { positions, areas, err };
}

function AreaPicker({ areas, value, onChange }: { areas: [string, string][]; value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="stagger grid gap-2">
      {areas.map(([id, name]) => {
        const on = value.includes(id), meta = AREA_META[id], Icon = meta?.icon ?? Users;
        return (
          <button type="button" key={id} onClick={() => toggle(id)} aria-pressed={on}
            className={cn('pressable flex items-center gap-3 rounded-xl border p-3 text-left', on ? 'border-accent bg-accent/10' : 'border-line hover:border-accent/40')}>
            <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', on ? 'bg-accent-solid text-white' : 'bg-surface-2 text-muted')}><Icon size={19} /></span>
            <span className="min-w-0 flex-1"><span className="block text-base font-semibold">{areaLabel(id, name)}</span><span className="block text-xs text-muted">{meta?.desc ?? ''}</span></span>
            <span className={cn('flex h-6 w-6 items-center justify-center rounded-full border', on ? 'border-accent bg-accent-solid text-white' : 'border-line')}>{on && <Check size={14} />}</span>
          </button>
        );
      })}
    </div>
  );
}

function PositionPicker({ positions, areas, join, onChange }: { positions: PublicPosition[]; areas: string[]; join: JoinData; onChange: (p: Partial<JoinData>) => void }) {
  const toggle = (id: string) => onChange({ positionIds: join.positionIds.includes(id) ? join.positionIds.filter((x) => x !== id) : [...join.positionIds, id] });
  const leads = join.leaderOf ?? [];
  const toggleLead = (id: string) => onChange({ leaderOf: leads.includes(id) ? leads.filter((x) => x !== id) : [...leads, id] });
  return (
    <div className="max-h-[50vh] space-y-4 overflow-y-auto pr-1">
      {areas.map((a) => {
        const list = positions.filter((p) => p.ministry_id === a);
        return (
          <div key={a}>
            <div className="mb-1.5 text-xs font-semibold text-muted">{areaLabel(a, list[0]?.ministry_name ?? a)}</div>
            <div className="stagger flex flex-wrap gap-1.5">
              {list.map((p) => {
                const on = join.positionIds.includes(p.id);
                return (
                  <button type="button" key={p.id} onClick={() => toggle(p.id)} aria-pressed={on}
                    className={cn('pressable inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm', on ? 'border-accent bg-accent/15 font-semibold text-fg' : 'border-line text-muted hover:border-accent/40 hover:text-fg')}>
                    {on && <Check size={14} className="anim-pop text-accent" />}{p.name}
                  </button>
                );
              })}
              <button type="button" onClick={() => toggleLead(a)} aria-pressed={leads.includes(a)}
                className={cn('pressable inline-flex items-center gap-1.5 rounded-full border border-dashed px-3 py-1.5 text-sm', leads.includes(a) ? 'border-warn bg-warn/15 font-semibold text-fg' : 'border-line text-muted hover:text-fg')}>
                <Crown size={14} className={leads.includes(a) ? 'text-warn' : ''} /> Sou líder
              </button>
            </div>
          </div>
        );
      })}
      {leads.length > 0 && <p className="text-xs text-muted">A liderança é confirmada pelo Pastor depois que você entrar.</p>}
    </div>
  );
}

function PasswordInput({ value, onChange, autoComplete, autoFocus, placeholder }: { value: string; onChange: (v: string) => void; autoComplete: string; autoFocus?: boolean; placeholder?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input type={show ? 'text' : 'password'} autoComplete={autoComplete} autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-11 pr-10 text-base" />
      <button type="button" onClick={() => setShow(!show)} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted hover:text-fg" aria-label={show ? 'Esconder senha' : 'Mostrar senha'}>
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}

/* ---------- Inscrição em etapas ---------- */
type StepKey = 'code' | 'name' | 'phone' | 'areas' | 'roles' | 'account' | 'review';
const STEP_META: Record<StepKey, { icon: typeof Ticket; title: (j: JoinData) => string; hint: string }> = {
  code: { icon: Ticket, title: () => 'Você recebeu um convite?', hint: 'Digite o código de 6 letras e números. Ele muda todo dia — peça o de hoje ao Pastor ou ao Líder.' },
  name: { icon: User, title: () => 'Como podemos te chamar?', hint: 'Seu nome e sobrenome, do jeito que a equipe te conhece.' },
  phone: { icon: Phone, title: (j) => `Prazer, ${j.name.trim().split(' ')[0] || 'irmão(ã)'}! Qual é o seu telefone?`, hint: 'Opcional: ajuda a liderança a falar com você. Os avisos de escala chegam pelo app e pelo Telegram.' },
  areas: { icon: Users, title: () => 'Em qual área você atua?', hint: 'Pode marcar mais de uma. Você só vai ver no app as áreas que escolher.' },
  roles: { icon: Music, title: () => 'E o que você faz em cada área?', hint: 'Escolha suas funções. Se for líder, toque em "Sou líder".' },
  account: { icon: Mail, title: () => 'Agora, seu acesso', hint: 'Com este e-mail e senha você entra no app e no site.' },
  review: { icon: Sparkles, title: () => 'Tudo certo?', hint: 'Confira antes de terminar.' },
};

function SignUpWizard({ withAccount, onCancel, onFinished }: { withAccount: boolean; onCancel?: () => void; onFinished?: () => void }) {
  const steps: StepKey[] = withAccount ? ['code', 'name', 'phone', 'areas', 'roles', 'account', 'review'] : ['code', 'name', 'phone', 'areas', 'roles', 'review'];
  const pub = usePublicPositions();
  const [areas, setAreas] = useState<string[]>([]);
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [join, setJoin] = useState<JoinData>(EMPTY_JOIN);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [shake, setShake] = useState(0);
  const step = steps[i];
  const meta = STEP_META[step];
  const set = (p: Partial<JoinData>) => { setErr(''); setJoin((j) => ({ ...j, ...p })); };

  const valid: Record<StepKey, boolean> = {
    code: join.code.length === 6,
    name: join.name.trim().split(/\s+/).length >= 2 || join.name.trim().length >= 3,
    phone: !digits(join.phone) || digits(join.phone).length >= 10,
    areas: areas.length > 0,
    roles: areas.length > 0 && areas.every((a) => (join.leaderOf ?? []).includes(a) || join.positionIds.some((p) => pub.positions?.find((x) => x.id === p)?.ministry_id === a)),
    account: /\S+@\S+\.\S+/.test(email) && password.length >= 6,
    review: true,
  };
  const fail = (m: string) => { setErr(m); setShake((n) => n + 1); };
  const go = (n: number) => { setErr(''); setDir(n > i ? 1 : -1); setI(n); };

  const next = async () => {
    if (busy) return;
    if (!valid[step]) {
      return fail({ code: 'O código tem 6 caracteres.', name: 'Escreva seu nome.', phone: 'Use DDD + número, ex.: (22) 99999-0000.', areas: 'Escolha pelo menos uma área.', roles: 'Escolha pelo menos uma função em cada área marcada.', account: 'Use um e-mail válido e senha com 6 caracteres ou mais.', review: '' }[step]);
    }
    if (step === 'code') {
      setBusy(true);
      try {
        if (!(await checkInviteCode(join.code))) return fail('Código inválido ou vencido. Peça o código de hoje ao Pastor ou ao Líder.');
      } catch (e) { return fail((e as Error).message); } finally { setBusy(false); }
    }
    if (step === 'review') {
      setBusy(true);
      try {
        if (withAccount) {
          if (!(await authActions.signUp(email, password, join))) return fail(useAuth.getState().error ?? 'Não deu para criar a conta.');
          useAuth.setState({ info: null });
          setDone(true);
        } else {
          const e = await authActions.joinWithCode(join);
          if (e) return fail(e);
          onFinished?.();
        }
      } finally { setBusy(false); }
      return;
    }
    go(i + 1);
  };
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <Card className="anim-enter space-y-4 p-6 text-center">
        <span className="anim-pop mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-ok/15 text-ok"><MailCheck size={30} /></span>
        <div>
          <h2 className="text-xl font-bold">Conta criada!</h2>
          <p className="mt-1 text-sm text-muted">Enviamos um link para <b className="text-fg">{email}</b>. Abra o e-mail, toque no link para confirmar e depois entre aqui com sua senha. Em seguida o líder da sua área (ou o Pastor) aprova a sua entrada.</p>
        </div>
        <p className="text-xs text-muted">Não chegou? Olhe a caixa de spam ou “Promoções”.</p>
        <Button variant="primary" size="lg" className="w-full justify-center" onClick={onCancel}>Ir para “Entrar”</Button>
      </Card>
    );
  }

  const Icon = meta.icon;
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 px-4 pt-4">
        <button type="button" onClick={() => (i === 0 ? onCancel?.() : go(i - 1))} className="pressable rounded-full p-1.5 text-muted hover:bg-surface-2 hover:text-fg" aria-label={i === 0 ? 'Cancelar' : 'Voltar'}>
          <ArrowLeft size={18} />
        </button>
        <div className="flex flex-1 gap-1" aria-label={`Etapa ${i + 1} de ${steps.length}`}>
          {steps.map((s, k) => (
            <span key={s} className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
              <span className="block h-full rounded-full bg-accent transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]" style={{ width: k < i ? '100%' : k === i ? '50%' : '0%' }} />
            </span>
          ))}
        </div>
        <span className="w-10 text-right text-[11px] font-semibold text-muted tabular">{i + 1}/{steps.length}</span>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); void next(); }} className="p-5 pt-4">
        <div key={step} className="anim-enter-x space-y-4" style={{ '--from-x': `${dir * 28}px` } as React.CSSProperties}>
          <div className="space-y-1.5">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/15 text-accent"><Icon size={22} /></span>
            <h2 className="text-xl leading-snug font-bold">{meta.title(join)}</h2>
            <p className="text-sm text-muted">{meta.hint}</p>
          </div>

          <div key={shake} className={shake ? 'animate-[ibm-shake_.4s]' : ''}>
            {step === 'code' && <CodeInput value={join.code} onChange={(code) => set({ code })} invalid={!!err} />}
            {step === 'name' && <Input autoFocus autoComplete="name" className="h-12 text-lg" value={join.name} onChange={(e) => set({ name: e.target.value })} placeholder="Nome e sobrenome" />}
            {step === 'phone' && <Input autoFocus type="tel" inputMode="tel" autoComplete="tel" className="h-12 text-lg tabular" value={join.phone} onChange={(e) => set({ phone: maskPhone(e.target.value) })} placeholder="(22) 99999-0000" />}
            {step === 'areas' && (pub.positions ? <AreaPicker areas={pub.areas} value={areas} onChange={(v) => {
              setErr(''); setAreas(v);
              setJoin((j) => ({ ...j, positionIds: j.positionIds.filter((p) => v.includes(pub.positions!.find((x) => x.id === p)?.ministry_id ?? '')), leaderOf: (j.leaderOf ?? []).filter((m) => v.includes(m)) }));
            }} /> : <div className="flex items-center gap-2 py-6 text-sm text-muted"><Loader2 size={15} className="animate-spin" /> Carregando áreas...</div>)}
            {step === 'areas' && pub.err && <p className="text-xs text-danger">{pub.err}</p>}
            {step === 'roles' && pub.positions && <PositionPicker positions={pub.positions} areas={areas} join={join} onChange={set} />}
            {step === 'account' && (
              <div className="space-y-3">
                <Field label="E-mail"><Input autoFocus type="email" autoComplete="email" className="h-11 text-base" value={email} onChange={(e) => { setErr(''); setEmail(e.target.value); }} placeholder="seu@email.com" /></Field>
                <Field label="Crie uma senha">
                  <PasswordInput value={password} onChange={(v) => { setErr(''); setPassword(v); }} autoComplete="new-password" placeholder="Mínimo de 6 caracteres" />
                </Field>
                <div className="flex gap-1">{[6, 8, 12].map((n) => <span key={n} className={cn('h-1 flex-1 rounded-full transition-colors', password.length >= n ? (n === 12 ? 'bg-ok' : n === 8 ? 'bg-accent' : 'bg-warn') : 'bg-surface-3')} />)}</div>
              </div>
            )}
            {step === 'review' && (
              <div className="divide-y divide-line rounded-xl border border-line">
                {([
                  ['Código', join.code, 0], ['Nome', join.name, 1], ['Telefone', join.phone, 2],
                  ['Áreas', areas.map((a) => areaLabel(a, a)).join(', '), 3],
                  ['Funções', [...join.positionIds.map((p) => pub.positions?.find((x) => x.id === p)?.name ?? p), ...(join.leaderOf ?? []).map((a) => `Líder de ${areaLabel(a, a)}`)].join(', '), 4],
                  ...(withAccount ? [['E-mail', email, 5] as const] : []),
                ] as const).map(([k, v, n]) => (
                  <button type="button" key={k} onClick={() => go(n)} className="pressable flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-surface-2">
                    <span className="w-20 text-xs text-muted">{k}</span><span className="min-w-0 flex-1 truncate font-medium">{v}</span><span className="text-xs text-accent">Alterar</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {err && <p role="alert" className="anim-enter rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">{err}</p>}

          <Button type="submit" variant="primary" size="lg" className="w-full justify-center" disabled={busy}>
            {busy ? <Loader2 size={17} className="animate-spin" /> : step === 'review' ? <Check size={17} /> : null}
            {step === 'review' ? (withAccount ? 'Criar minha conta' : 'Entrar na equipe') : 'Continuar'}
            {!busy && step !== 'review' && <ArrowRight size={17} />}
          </Button>
        </div>
      </form>
    </Card>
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

/** Tela de login real (Supabase Auth): e-mail/senha, Google, inscrição em etapas e recuperação de senha. */
export function LoginScreen({ showGoogle = true, subtitle, footer }: { showGoogle?: boolean; subtitle?: ReactNode; footer?: ReactNode }) {
  const { status, email: sessionEmail, error, info } = useAuth();
  const [mode, setMode] = useState<Mode>('entrar');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);

  const act = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  const switchMode = (m: Mode) => { useAuth.setState({ error: null, info: null }); setMode(m); };
  const compactHead = mode === 'criar' || status === 'no_profile';
  const shell = (children: ReactNode) => (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden p-6">
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[42rem] -translate-x-1/2 rounded-full opacity-60 blur-3xl" style={{ background: 'radial-gradient(closest-side, color-mix(in oklab, var(--accent) 28%, transparent), transparent)' }} />
      <div className="relative flex w-full max-w-sm flex-col gap-5">
        <div className={cn('anim-enter flex items-center gap-3 transition-all', compactHead ? 'flex-row' : 'flex-col text-center')}>
          <LogoMark size={compactHead ? 40 : 60} />
          <div className={compactHead ? '' : 'space-y-1'}>
            <h1 className={cn('font-bold', compactHead ? 'text-lg' : 'text-2xl')}>IBM Studio</h1>
            <p className={cn('text-muted', compactHead ? 'text-xs' : 'text-sm')}>{subtitle ?? <>Ministério de Mídia, Som e Louvor<br />Igreja Batista Memorial · Nova Friburgo</>}</p>
          </div>
        </div>
        <div key={mode + status} className="anim-enter">{children}</div>
        {footer}
      </div>
    </div>
  );
  const messages = (
    <>
      {error && <p role="alert" className="anim-enter rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>}
      {info && <p className="anim-enter rounded-lg bg-ok/10 px-3 py-2 text-xs text-ok">{info}</p>}
    </>
  );

  if (status === 'loading') {
    return shell(<div className="flex items-center justify-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Conectando à nuvem...</div>);
  }

  if (status === 'no_profile') {
    return shell(
      <div className="space-y-3">
        <div className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 p-3 text-xs">
          <ShieldAlert size={16} className="mt-0.5 shrink-0 text-warn" />
          <span>A conta <b>{sessionEmail}</b> entrou, mas ainda não faz parte da equipe. Faltam só alguns passos.</span>
        </div>
        <SignUpWizard withAccount={false} onCancel={() => act(authActions.signOut)} />
        <div className="flex justify-center gap-2">
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(authActions.retryProfile)}><RefreshCw size={13} /> Verificar de novo</Button>
          <Button size="sm" variant="ghost" onClick={() => act(authActions.signOut)}><LogOut size={13} /> Sair</Button>
        </div>
      </div>,
    );
  }

  if (status === 'password_recovery') {
    const mismatch = password2.length > 0 && password !== password2;
    return shell(
      <Card className="space-y-3 p-5">
        <div className="flex items-center gap-2 text-base font-bold"><KeyRound size={18} className="text-accent" /> Criar nova senha</div>
        <Field label="Nova senha"><PasswordInput autoFocus value={password} onChange={setPassword} autoComplete="new-password" /></Field>
        <Field label="Repita a nova senha"><PasswordInput value={password2} onChange={setPassword2} autoComplete="new-password" /></Field>
        {mismatch && <p className="text-xs text-danger">As senhas não são iguais.</p>}
        <Button variant="primary" size="lg" className="w-full justify-center" disabled={busy || password.length < 6 || password !== password2} onClick={() => act(() => authActions.updatePassword(password))}>Salvar nova senha</Button>
        {messages}
      </Card>,
    );
  }

  if (mode === 'criar') return shell(<SignUpWizard withAccount onCancel={() => switchMode('entrar')} />);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'entrar') void act(() => authActions.signIn(email, password));
    else void act(() => authActions.resetPassword(email));
  };

  return shell(
    <div className="space-y-3">
      <Card className="space-y-4 p-5">
        <div>
          <h2 className="text-lg font-bold">{mode === 'entrar' ? 'Que bom te ver!' : 'Esqueceu a senha?'}</h2>
          <p className="text-xs text-muted">{mode === 'entrar' ? 'Entre com seu e-mail e senha.' : 'O link chega no seu e-mail e abre no navegador. Crie a nova senha lá e depois entre com ela aqui.'}</p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <Field label="E-mail"><Input type="email" autoComplete="email" required className="h-11 text-base" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu@email.com" /></Field>
          {mode === 'entrar' && (
            <Field label="Senha"><PasswordInput value={password} onChange={setPassword} autoComplete="current-password" /></Field>
          )}
          <Button type="submit" variant="primary" size="lg" className="w-full justify-center" disabled={busy}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />}
            {mode === 'entrar' ? 'Entrar' : 'Enviar link de nova senha'}
          </Button>
        </form>
        {showGoogle && mode === 'entrar' && (
          <>
            <div className="flex items-center gap-2 text-[11px] text-muted"><span className="h-px flex-1 bg-line" />ou<span className="h-px flex-1 bg-line" /></div>
            <Button className="w-full justify-center" disabled={busy} onClick={() => act(authActions.signInWithGoogle)}><GoogleIcon /> Entrar com Google</Button>
          </>
        )}
        {messages}
        <div className="flex justify-between text-xs">
          {mode === 'entrar'
            ? <button className="text-muted hover:text-fg" onClick={() => switchMode('esqueci')}>Esqueci minha senha</button>
            : <button className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => switchMode('entrar')}><ArrowLeft size={13} /> Voltar para “Entrar”</button>}
        </div>
      </Card>
      {mode === 'entrar' && (
        <button onClick={() => switchMode('criar')} className="pressable flex w-full items-center gap-3 rounded-xl border border-dashed border-accent/40 bg-accent/5 p-3.5 text-left hover:bg-accent/10">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent"><Ticket size={19} /></span>
          <span className="min-w-0 flex-1"><b className="block text-sm">Primeira vez aqui?</b><span className="text-xs text-muted">Tenho um código de convite — quero entrar na equipe</span></span>
          <ArrowRight size={17} className="text-accent" />
        </button>
      )}
    </div>,
  );
}
