import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { X } from 'lucide-react';
import { cn } from './cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'outline';
type Size = 'sm' | 'md' | 'lg' | 'icon';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent-solid text-accent-fg hover:brightness-110',
  secondary: 'bg-surface-2 text-fg hover:bg-surface-3 border border-line',
  ghost: 'text-fg hover:bg-surface-2',
  danger: 'bg-danger-solid text-white hover:brightness-110',
  success: 'bg-ok-solid text-white hover:brightness-110',
  outline: 'border border-line text-fg hover:bg-surface-2',
};
const SIZES: Record<Size, string> = {
  sm: 'h-8 px-2.5 text-xs gap-1.5',
  md: 'h-9 px-3.5 text-sm gap-2',
  lg: 'h-11 px-5 text-base gap-2',
  icon: 'h-9 w-9 justify-center',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ className, variant = 'secondary', size = 'md', type = 'button', ...p }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn('inline-flex shrink-0 items-center rounded-lg font-medium select-none pressable disabled:pointer-events-none disabled:opacity-40', VARIANTS[variant], SIZES[size], className)}
      {...p}
    />
  );
});

type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'accent';
const TONES: Record<Tone, string> = {
  neutral: 'bg-surface-3 text-muted',
  ok: 'bg-ok/15 text-ok',
  warn: 'bg-warn/15 text-warn',
  danger: 'bg-danger/15 text-danger',
  accent: 'bg-accent/15 text-accent',
};
export function Badge({ tone = 'neutral', className, ...p }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap', TONES[tone], className)} {...p} />;
}

export function Card({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-xl border border-line bg-surface shadow-[0_1px_2px_rgba(0,0,0,.12)]', className)} {...p} />;
}

export function SectionTitle({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-center justify-between gap-2 px-1 pb-2', className)}>
      <h3 className="text-[13px] font-semibold text-fg/85">{children}</h3>
      {right}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn('h-9 w-full rounded-lg border border-line-strong bg-bg px-3 text-sm text-fg transition-[border-color,box-shadow] placeholder:text-muted/70 hover:border-muted/50 focus:border-accent focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_22%,transparent)] focus:outline-none', className)} {...p} />;
});

export function Textarea({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn('w-full rounded-lg border border-line-strong bg-bg px-3 py-2 text-sm text-fg transition-[border-color,box-shadow] placeholder:text-muted/70 hover:border-muted/50 focus:border-accent focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_22%,transparent)] focus:outline-none', className)} {...p} />;
}

export function Select({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn('h-9 rounded-lg border border-line-strong bg-bg px-2 text-sm text-fg transition-[border-color,box-shadow] hover:border-muted/50 focus:border-accent focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_22%,transparent)] focus:outline-none', className)} {...p} />;
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-muted/80">{hint}</span>}
    </label>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, format, onReset, className }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void;
  format?: (v: number) => string; onReset?: () => void; className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <div className="flex items-center justify-between text-xs">
        <button type="button" className="text-muted hover:text-fg" onDoubleClick={onReset} title="Duplo clique para zerar">{label}</button>
        <span className="tabular-nums text-fg">{format ? format(value) : value}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} onDoubleClick={onReset} className="w-full" />
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, className, size = 'md' }: {
  value: T; options: { value: T; label: ReactNode; disabled?: boolean }[]; onChange: (v: T) => void; className?: string; size?: 'sm' | 'md';
}) {
  // Indicador que desliza até a opção ativa (medido no DOM, acompanha redimensionamento).
  const box = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const idx = options.findIndex((o) => o.value === value);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const btn = el.children[idx + 1] as HTMLElement | undefined;
      setPill(btn ? { left: btn.offsetLeft, width: btn.offsetWidth } : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [idx, options.length]);
  return (
    <div ref={box} role="tablist" className={cn('relative inline-flex rounded-lg border border-line bg-bg p-0.5', className)}>
      <span aria-hidden className="pointer-events-none absolute top-0.5 bottom-0.5 rounded-md bg-surface-3 shadow-sm transition-[left,width] duration-300 ease-[cubic-bezier(.16,1,.3,1)]" style={pill ? { left: pill.left, width: pill.width } : { opacity: 0 }} />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            'relative rounded-md font-medium whitespace-nowrap transition-colors disabled:opacity-30',
            size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm',
            value === o.value ? 'text-fg' : 'text-muted hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// Botão Voltar do Android/navegador fecha só o diálogo de cima (cada diálogo aberto ganha uma entrada no histórico).
const dialogStack: { id: string; close: () => void }[] = [];
let dialogBacks = 0; // "voltar" que o próprio app pediu ao fechar um diálogo (não é o usuário)
let popHandled = false;
let dialogSeq = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    popHandled = false;
    if (dialogBacks > 0) { dialogBacks--; popHandled = true; return; }
    const top = dialogStack[dialogStack.length - 1];
    if (top && history.state?.ibmDialog !== top.id) { popHandled = true; dialogStack.pop(); top.close(); }
  });
}
/** Para quem também ouve `popstate` (registrado depois deste módulo): true se este Voltar era de um diálogo. */
export function consumeDialogPop(): boolean { return popHandled; }

export function Dialog({ open, onClose, title, children, footer, className }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; className?: string;
}) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const id = `dlg${++dialogSeq}`;
    const entry = { id, close: () => closeRef.current() };
    dialogStack.push(entry);
    // Adiado: no modo de desenvolvimento o React monta/desmonta/monta na hora; assim não sobra entrada solta.
    let pushed = false;
    const t = setTimeout(() => { pushed = true; history.pushState({ ...(history.state ?? {}), ibmDialog: id }, ''); }, 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || dialogStack[dialogStack.length - 1] !== entry) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      clearTimeout(t);
      const at = dialogStack.indexOf(entry);
      if (at >= 0) dialogStack.splice(at, 1); // fechou pelo botão/Esc (pelo Voltar já saiu da pilha)
      // Tira do histórico a entrada que sobrou de um diálogo que não está mais aberto.
      const st = history.state?.ibmDialog as string | undefined;
      if (pushed && at >= 0 && st && !dialogStack.some((d) => d.id === st)) { dialogBacks++; history.back(); }
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" style={{ animation: 'ibm-fade .2s ease-out' }} onMouseDown={onClose}>
      <div role="dialog" aria-modal className={cn('flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-line bg-surface shadow-[0_24px_64px_-12px_rgba(0,0,0,.55)]', className)} style={{ animation: 'ibm-dialog .28s cubic-bezier(.16,1,.3,1)' }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="text-base font-semibold">{title}</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar"><X size={18} /></Button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
      {icon && <div className="anim-pop flex h-16 w-16 items-center justify-center rounded-2xl bg-accent/10 text-accent">{icon}</div>}
      <h3 className="text-base font-semibold">{title}</h3>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
      {action}
    </div>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name.replace(/^Pr\.\s*/, '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return (
    <span className={cn('inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white', className)} style={{ background: `hsl(${h} 45% 42%)` }}>
      {initials}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-bg px-1 py-px font-mono text-[10px] text-muted">{children}</kbd>;
}
