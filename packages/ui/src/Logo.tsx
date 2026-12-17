export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <defs>
        <linearGradient id="ibmg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4f8cff" />
          <stop offset="1" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#ibmg)" />
      <path d="M9 22V10M14 22v-7M19 22V8M24 22v-4" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <LogoMark />
      {!compact && (
        <div className="leading-tight">
          <div className="text-sm font-bold tracking-tight">IBM Studio</div>
          <div className="text-[10px] text-muted">Mídia · Som · Louvor</div>
        </div>
      )}
    </div>
  );
}
