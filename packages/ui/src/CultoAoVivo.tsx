import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BellRing, Clock, Maximize2, Radio, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react';
import { canPublishLive, formatDuration } from '@ibm/core';
import { currentUser, endingSoon, liveIsStale, useStudio, publishLive, useLiveStatus, useVideoViewer, watchLive, watchVideo } from '@ibm/data';
import { useAccess } from './access';
import { AreaNotes, noteAreas } from './AreaNotes';
import { Button, Card } from './primitives';
import { cn } from './cn';

function useTick(ms: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

const TYPE_LABEL: Record<string, string> = { song: 'Música', bible: 'Leitura bíblica', media: 'Vídeo / mídia', note: '' };

/**
 * Acompanhar o culto de fora da sala (ex.: Ministério Infantil): 75% vídeo interno, 25% liturgia em tempo real.
 * Só visualização. Vídeo e liturgia são independentes: se o vídeo cair, a liturgia continua.
 */
export function CultoAoVivo({ compact = false, extra }: { compact?: boolean; extra?: ReactNode }) {
  const { status: s, link, error } = useLiveStatus();
  const video = useVideoViewer();
  const access = useAccess();
  const me = useStudio(currentUser);
  const positions = useStudio((x) => x.positions);
  const now = useTick(1000);
  useEffect(() => watchLive(), []);
  useEffect(() => { watchVideo(s.event_id ? s.video_peer : null, s.video_user); }, [s.event_id, s.video_peer, s.video_user]);
  useEffect(() => () => watchVideo(null, null), []);

  const live = !!s.event_id;
  const stale = liveIsStale(s, now);
  const item = s.items[s.item_index];
  const next = s.items.slice(s.item_index + 1, s.item_index + 4);
  const remaining = item && s.item_started_at ? item.duration_sec - (now - s.item_started_at) / 1000 : null;
  const total = s.service_started_at ? (now - s.service_started_at) / 1000 : null;
  const leftTotal = remaining != null ? Math.max(0, remaining) + s.items.slice(s.item_index + 1).reduce((a, i) => a + (i.duration_sec || 0), 0) : null;
  const ending = endingSoon(s);
  const offline = link === 'offline' || (typeof navigator !== 'undefined' && navigator.onLine === false);

  return (
    <div className={cn('flex h-full min-h-0 flex-col gap-3', !compact && 'p-4')}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <StatusPill ok={!offline && !stale} warn={stale && !offline}
          text={offline ? 'Sem internet — mostrando o último estado' : stale ? 'O PC do culto parou de atualizar' : link === 'connecting' ? 'Conectando…' : 'Conectado em tempo real'} />
        {live && <span className="flex items-center gap-1 rounded-full bg-danger/15 px-2 py-1 font-semibold text-danger"><Radio size={12} className="animate-pulse" />AO VIVO · {s.event_title}</span>}
        {total != null && live && <span className="text-muted">culto há {formatDuration(total)}</span>}
        {extra && <div className="ml-auto flex items-center gap-2">{extra}</div>}
      </div>
      {error && <p className="rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn">{error}</p>}
      {ending && live && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-warn/50 bg-warn/15 px-4 py-3 text-sm font-semibold text-warn">
          <BellRing size={18} className="animate-bounce" />
          {s.ending_at ? 'O culto está terminando — preparem as crianças.' : 'O culto está chegando ao fim (último bloco a seguir).'}
          {leftTotal != null && <span className="ml-auto font-normal tabular-nums">≈ {formatDuration(leftTotal)} restantes</span>}
        </div>
      )}

      <div className={cn('grid min-h-0 flex-1 gap-3', compact ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-[3fr_1fr]')}>
        <VideoPane stream={video.stream} state={!live ? 'nolive' : !s.video_peer ? 'novideo' : video.link} />
        <Card className="flex min-h-0 flex-col gap-3 overflow-y-auto p-4">
          {!live ? (
            <p className="m-auto text-center text-sm text-muted">Nenhum culto ao vivo agora.<br />Quando a equipe começar, aparece aqui sozinho.</p>
          ) : (
            <>
              <div>
                <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">Agora</div>
                <div className="mt-1 text-xl leading-tight font-bold">{item?.title ?? '—'}</div>
                {item && <div className="text-xs text-muted">{TYPE_LABEL[item.type] ?? ''}</div>}
                {remaining != null && (
                  <div className={cn('mt-2 flex items-center gap-1.5 text-2xl font-bold tabular-nums', remaining < 0 ? 'text-danger' : 'text-fg')}>
                    <Clock size={18} className="text-muted" />{remaining < 0 ? '+' : ''}{formatDuration(Math.abs(remaining))}
                  </div>
                )}
              </div>
              <AreaNotes areas={noteAreas(access, me, positions)} eventId={s.event_id} />
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-3" aria-label="Andamento do culto">
                <div className="h-full bg-[var(--tab,#ef4444)] transition-all" style={{ width: `${s.items.length ? ((s.item_index + 1) / s.items.length) * 100 : 0}%` }} />
              </div>
              <div>
                <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">A seguir</div>
                {next.length ? (
                  <ol className="mt-1 space-y-1.5">
                    {next.map((n, i) => (
                      <li key={i} className="flex items-baseline gap-2 text-sm"><span className="w-4 text-xs text-muted">{s.item_index + 2 + i}</span><span className="flex-1">{n.title}</span>{n.duration_sec > 0 && <span className="text-xs text-muted tabular-nums">{formatDuration(n.duration_sec)}</span>}</li>
                    ))}
                  </ol>
                ) : <p className="mt-1 text-sm text-muted">Último bloco do culto.</p>}
              </div>
              {leftTotal != null && <p className="mt-auto text-xs text-muted">Previsão para terminar: <b className="text-fg">{new Date(now + leftTotal * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</b></p>}
              {canPublishLive(access) && (
                <Button size="sm" variant={s.ending_at ? 'secondary' : 'primary'} onClick={() => void publishLive({ ending_at: s.ending_at ? null : Date.now() })}>
                  <BellRing size={14} />{s.ending_at ? 'Cancelar aviso de encerramento' : 'Avisar que o culto está terminando'}
                </Button>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

function StatusPill({ ok, warn, text }: { ok: boolean; warn?: boolean; text: string }) {
  const Icon = ok ? Wifi : WifiOff;
  return (
    <span className={cn('flex items-center gap-1.5 rounded-full px-2 py-1 font-medium', ok ? 'bg-ok/15 text-ok' : warn ? 'bg-warn/15 text-warn' : 'bg-danger/15 text-danger')}>
      <Icon size={12} />{text}
    </span>
  );
}

function VideoPane({ stream, state }: { stream: MediaStream | null; state: 'nolive' | 'novideo' | 'off' | 'connecting' | 'connected' | 'failed' | 'noanswer' }) {
  const ref = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [muted, setMuted] = useState(true); // navegadores só tocam sozinho sem som
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream; }, [stream]);
  const showVideo = state === 'connected' && stream;
  const msg = {
    nolive: 'Sem culto ao vivo.',
    novideo: 'A equipe de Transmissão ainda não ligou o vídeo interno. A liturgia ao lado continua funcionando.',
    off: 'Vídeo desligado.',
    connecting: 'Conectando ao vídeo do culto…',
    connected: '',
    failed: 'O vídeo caiu — tentando reconectar. A liturgia continua funcionando.',
    noanswer: 'O PC da Transmissão não está respondendo (o app pode ter fechado ou a câmera desligado). Peça para abrir o app de novo ou religar o vídeo interno na aba Transmissão. Continuo tentando sozinho.',
  }[state];
  return (
    <div ref={box} className="relative flex min-h-[200px] items-center justify-center overflow-hidden rounded-xl bg-black">
      <video ref={ref} autoPlay playsInline muted={muted} className={cn('h-full w-full object-contain', !showVideo && 'invisible')} />
      {!showVideo && <p className="absolute inset-0 m-auto flex max-w-sm items-center justify-center p-6 text-center text-sm text-white/70">{msg}</p>}
      {showVideo && (
        <div className="absolute right-2 bottom-2 flex gap-1.5">
          <button className="rounded-full bg-black/60 p-2 text-white" aria-label={muted ? 'Ligar som' : 'Desligar som'} onClick={() => setMuted(!muted)}>{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
          <button className="rounded-full bg-black/60 p-2 text-white" aria-label="Tela cheia" onClick={() => void box.current?.requestFullscreen?.()}><Maximize2 size={16} /></button>
        </div>
      )}
    </div>
  );
}
