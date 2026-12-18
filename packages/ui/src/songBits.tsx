import { useState } from 'react';
import { ExternalLink, ListMusic, Loader2, Music, Music2, Paperclip, Type, Video } from 'lucide-react';
import { referenceFlags, type Song, type SongAttachment, type SongVersion } from '@ibm/core';
import { songFileUrl } from '@ibm/data';
import { Button } from './primitives';
import { cn } from './cn';
import { openExternal } from './external';

export const REF_META = [
  { key: 'lyrics', label: 'Letra', icon: Type },
  { key: 'chords', label: 'Cifra', icon: ListMusic },
  { key: 'audio', label: 'Áudio', icon: Music },
  { key: 'video', label: 'Vídeo', icon: Video },
] as const;

export function SongCover({ url, size = 48, className }: { url?: string; size?: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  return url && !broken ? (
    <img src={url} alt="" width={size} height={size} onError={() => setBroken(true)}
      className={cn('shrink-0 rounded-lg object-cover', className)} style={{ width: size, height: size }} />
  ) : (
    <div className={cn('flex shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-accent/40 to-accent/10 text-accent', className)} style={{ width: size, height: size }}>
      <Music2 size={Math.round(size * 0.42)} />
    </div>
  );
}

/** Ícones de letra / cifra / áudio / vídeo: acesos quando a música tem a referência. */
export function RefIcons({ song, className }: { song: Song; className?: string }) {
  const f = referenceFlags(song);
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      {REF_META.map(({ key, label, icon: Icon }) => (
        <span key={key} title={f[key] ? label : `Sem ${label.toLowerCase()}`} aria-label={f[key] ? label : undefined}>
          <Icon size={13} className={f[key] ? 'text-accent' : 'text-muted/30'} />
        </span>
      ))}
    </span>
  );
}

export function AttachmentButton({ att, size = 'sm' }: { att: SongAttachment; size?: 'sm' | 'md' }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const open = async () => {
    setBusy(true); setErr(null);
    try { openExternal(await songFileUrl(att)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <span className="inline-flex flex-col">
      <Button size={size} onClick={() => void open()} title={att.name}>
        {busy ? <Loader2 size={13} className="animate-spin" /> : <Paperclip size={13} />}
        <span className="max-w-40 truncate">{att.name}</span>
      </Button>
      {err && <span className="text-[10px] text-danger">{err}</span>}
    </span>
  );
}

/** Botões para abrir as referências da versão (letra, cifra, áudio, vídeo, extras e anexos). */
export function VersionLinks({ version }: { version: SongVersion }) {
  const items = [
    ...REF_META.filter((m) => version.refs[m.key]).map((m) => ({ label: m.label, url: version.refs[m.key]!, icon: m.icon })),
    ...version.extra_refs.filter((r) => r.url).map((r) => ({ label: r.label || 'Link', url: r.url, icon: ExternalLink })),
  ];
  if (!items.length && !version.attachments.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((it, i) => (
        <Button key={i} size="sm" onClick={() => openExternal(it.url)} title={it.url}><it.icon size={13} /> {it.label}</Button>
      ))}
      {version.attachments.map((a) => <AttachmentButton key={a.path} att={a} />)}
    </div>
  );
}
