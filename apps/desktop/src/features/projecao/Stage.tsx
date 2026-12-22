import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { formatDuration, type ProjectionTheme, type ThemeStyle } from '@ibm/core';
import { LogoMark } from '@ibm/ui';
import type { ProjectionState } from './state';
import { ensureGoogleFont } from '../../lib/googleFonts';
import { parseMediaRef, useResolvedMedia } from './mediaLibrary';

export type StageKind = 'main' | 'stage' | 'lower';

function useTick(ms = 500) {
  const [, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((n) => n + 1), ms); return () => clearInterval(t); }, [ms]);
}

/** Renderiza uma saída 1920×1080 escalada para caber no contêiner (preview ou janela fullscreen). */
/** `preview`: miniatura no painel do operador — sempre sem som (o som sai só da janela do telão). */
export function Stage({ kind, state: live, theme, className, preview }: { kind: StageKind; state: ProjectionState; theme?: ProjectionTheme; className?: string; preview?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // Congelar: telão e transmissão ficam na última imagem; o retorno de palco segue ao vivo.
  // Só fundo/mídia/texto ficam parados; Tela preta, Logo, aviso, contagem e "ocultar texto" seguem sempre ao vivo.
  const snap = useRef(live);
  if (kind === 'stage' || !live.frozen) snap.current = live;
  const frozenView = live.frozen ? { ...snap.current, blackout: live.blackout, logo: live.logo, alert: live.alert, countdownTo: live.countdownTo, hideText: live.hideText, theme: snap.current.theme } : live;
  const state = kind === 'stage' ? live : frozenView.hideText ? { ...frozenView, text: null } : frozenView;
  const [scale, setScale] = useState(0.2);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(el.clientWidth / 1920, el.clientHeight / 1080)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className={className} style={{ position: 'relative', overflow: 'hidden', background: kind === 'lower' ? 'transparent' : '#000' }}>
      <div style={{ width: 1920, height: 1080, transform: `scale(${scale})`, transformOrigin: 'top left', position: 'absolute', left: 0, top: 0 }}>
        {kind === 'main' && <MainOutput state={state} theme={theme} silent={!!preview} />}
        {kind === 'stage' && <StageOutput state={state} />}
        {kind === 'lower' && <LowerThirdOutput state={state} />}
      </div>
    </div>
  );
}

const fill: CSSProperties = { position: 'absolute', inset: 0 };

function FadeText({ children, k, style }: { children: React.ReactNode; k: string; style?: CSSProperties }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => { setVisible(false); const t = requestAnimationFrame(() => setVisible(true)); return () => cancelAnimationFrame(t); }, [k]);
  return <div style={{ ...style, transition: 'opacity 350ms ease, transform 350ms ease', opacity: visible ? 1 : 0, transform: visible ? 'none' : 'translateY(12px)' }}>{children}</div>;
}

function MainOutput({ state, theme: themeProp, silent }: { state: ProjectionState; theme?: ProjectionTheme; silent?: boolean }) {
  useTick(500);
  const theme = state.theme ?? themeProp;
  const st = theme?.style ?? {};
  const bg = state.background;
  const font = theme?.font_family ?? 'Inter Variable, Inter, sans-serif';
  const size = theme?.font_size ?? 64;
  const align = st.text_align ?? 'center';
  const m = st.margin ?? { top: 80, right: 140, bottom: 80, left: 140 };
  useEffect(() => { if (st.google_font) void ensureGoogleFont(st.google_font); }, [st.google_font]);
  // Fundos da biblioteca deste computador ("media:video:..."): vira blob: na hora.
  const bgUrl = useResolvedMedia(bg && (bg.kind === 'image' || bg.kind === 'video') ? bg.value : undefined);
  const themeUrl = useResolvedMedia(theme?.bg_media_url);
  const mediaUrlR = useResolvedMedia(state.media?.url);
  const themeIsVideo = parseMediaRef(theme?.bg_media_url)?.kind === 'video' || /^data:video|\.(mp4|webm|mov)(\?|$)/i.test(theme?.bg_media_url ?? '');
  const vertical = theme?.alignment === 'top' ? 'flex-start' : theme?.alignment === 'bottom' ? 'flex-end' : 'center';
  const themeBg = !bg && theme && (theme.bg_media_url || (theme.bg_color && theme.bg_color !== 'transparent'));
  return (
    <div style={{ ...fill, fontFamily: font, color: theme?.text_color ?? '#fff' }}>
      {/* Camada 1 — Fundo (manual; senão, o do tema) */}
      {bg && (bg.kind === 'video'
        ? (bgUrl ? <video key={bgUrl} src={bgUrl} autoPlay loop muted playsInline style={{ ...fill, width: '100%', height: '100%', objectFit: 'cover' }} /> : null)
        : bg.kind === 'image'
          ? (bgUrl ? <img src={bgUrl} style={{ ...fill, width: '100%', height: '100%', objectFit: 'cover' }} /> : null)
          : <div style={{ ...fill, background: bg.value }} />)}
      {themeBg && (theme!.bg_media_url
        ? (themeUrl ? (themeIsVideo
          ? <video key={themeUrl} src={themeUrl} autoPlay loop muted playsInline style={{ ...fill, width: '100%', height: '100%', objectFit: 'cover' }} />
          : <img src={themeUrl} style={{ ...fill, width: '100%', height: '100%', objectFit: 'cover' }} />) : <div style={{ ...fill, background: '#000' }} />)
        : <div style={{ ...fill, background: theme!.bg_color }} />)}
      {(bg?.kind === 'image' || bg?.kind === 'video' || theme?.bg_media_url) && !!st.bg_dim && <div style={{ ...fill, background: `rgba(0,0,0,${st.bg_dim})` }} />}
      {/* Camada 2 — Mídia */}
      {state.media && mediaUrlR && (state.media.kind === 'video'
        ? <video key={mediaUrlR} src={mediaUrlR} autoPlay playsInline muted={silent || !state.media.withAudio} style={{ ...fill, width: '100%', height: '100%', objectFit: 'contain', background: '#000' }} />
        : <img src={mediaUrlR} style={{ ...fill, width: '100%', height: '100%', objectFit: 'contain', background: '#000' }} />)}
      {/* Camada 3 — Texto */}
      {state.text && (
        <div style={{ ...fill, display: 'flex', alignItems: vertical, justifyContent: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center', padding: `${m.top}px ${m.right}px ${m.bottom}px ${m.left}px` }}>
          <FadeText k={state.text.text} style={{ textAlign: align, background: st.box, padding: st.box ? `${st.box_padding ?? 28}px ${Math.round((st.box_padding ?? 28) * 1.55)}px` : 0, borderRadius: st.box_radius ?? 18 }}>
            <div style={{
              fontSize: state.text.kind === 'bible' ? size * 0.85 : size, fontWeight: st.weight ?? 700, lineHeight: st.line_height ?? 1.25,
              fontStyle: st.italic ? 'italic' : 'normal', letterSpacing: st.letter_spacing ?? 0,
              textTransform: st.uppercase ? 'uppercase' : 'none', textShadow: textShadow(st),
            }}>{renderLines(st.comment_on_main ? state.text.text : stripComments(state.text.text), st, size)}</div>
            {state.text.reference && <div style={{ marginTop: 36, fontSize: size * (st.ref_scale ?? 0.55), fontWeight: 500, opacity: 0.85, textShadow: textShadow(st) }}>{state.text.reference}</div>}
          </FadeText>
        </div>
      )}
      {state.text?.footer && st.footer && state.text.kind === 'lyric' && (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 34, textAlign: 'center', fontSize: Math.round(size * 0.38), opacity: 0.75, fontWeight: 500 }}>{state.text.footer}</div>
      )}
      {/* Camada 4 — Overlay / Alertas */}
      {state.logo && (
        <div style={{ ...fill, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 30, background: state.text || state.media ? 'transparent' : 'rgba(0,0,0,.25)' }}>
          <LogoMark size={state.text || state.media ? 0 : 220} />
          {!(state.text || state.media) && <div style={{ fontSize: 72, fontWeight: 800, letterSpacing: -1 }}>Igreja Batista Memorial</div>}
        </div>
      )}
      {state.logo && (state.text || state.media) && <div style={{ position: 'absolute', right: 50, top: 40 }}><LogoMark size={90} /></div>}
      {state.countdownTo && (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: state.alert ? 170 : 60, textAlign: 'center', fontSize: 120, fontWeight: 800, fontVariantNumeric: 'tabular-nums', textShadow: '0 4px 24px rgba(0,0,0,.7)' }}>
          {formatDuration(Math.max(0, (state.countdownTo - Date.now()) / 1000))}
        </div>
      )}
      {state.alert && (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, background: '#dc2626', padding: '28px 0', fontSize: 56, fontWeight: 800, overflow: 'hidden', whiteSpace: 'nowrap' }}>
          {state.alert.length > 45
            ? <div style={{ display: 'inline-block', paddingLeft: '100%', animation: `ibm-marquee ${Math.max(10, state.alert.length * 0.28)}s linear infinite` }}>{state.alert}</div>
            : <div style={{ textAlign: 'center', padding: '0 60px' }}>{state.alert}</div>}
        </div>
      )}
      {state.blackout && <div style={{ ...fill, background: '#000' }} />}
    </div>
  );
}

function StageOutput({ state }: { state: ProjectionState }) {
  useTick(500);
  const now = new Date();
  const remaining = state.stageTimer?.endsAt ? (state.stageTimer.endsAt - Date.now()) / 1000 : null;
  return (
    <div style={{ ...fill, background: '#000', color: '#fff', fontFamily: 'Inter Variable, Inter, sans-serif', display: 'flex', flexDirection: 'column', padding: 50 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 64, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
        <span>{now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
        {state.stageTimer && (
          <span style={{ fontSize: 40, color: '#9ca3af' }}>
            {state.stageTimer.label}{' '}
            {remaining !== null && <b style={{ fontSize: 72, color: remaining < 0 ? '#ef4444' : remaining < 60 ? '#f59e0b' : '#22c55e' }}>{formatDuration(remaining)}</b>}
          </span>
        )}
      </div>
      {state.stageMessage && <div style={{ marginTop: 20, background: '#1d4ed8', borderRadius: 16, padding: '16px 28px', fontSize: 44, fontWeight: 700 }}>{state.stageMessage}</div>}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center' }}>
        <div style={{ fontSize: 96, fontWeight: 800, lineHeight: 1.2, whiteSpace: 'pre-line' }}>
          {state.blackout ? '' : state.text ? stageLines(state.text.text) : <span style={{ color: '#4b5563' }}>—</span>}
        </div>
      </div>
      <div style={{ borderTop: '3px solid #374151', paddingTop: 24, fontSize: 52, color: '#9ca3af', whiteSpace: 'pre-line', lineHeight: 1.25 }}>
        <span style={{ color: '#f59e0b', fontSize: 32, fontWeight: 700, display: 'block' }}>PRÓXIMO</span>
        {state.nextText ?? '—'}
      </div>
    </div>
  );
}

function LowerThirdOutput({ state }: { state: ProjectionState }) {
  const t = state.blackout ? null : state.text;
  const lines = t ? stripComments(t.text).split('\n').filter(Boolean) : [];
  return (
    <div style={{ ...fill, background: 'transparent', fontFamily: 'Inter Variable, Inter, sans-serif' }}>
      {t && (
        <FadeText k={t.text} style={{ position: 'absolute', left: 120, right: 120, bottom: 70 }}>
          <div style={{ background: 'linear-gradient(90deg, rgba(11,29,58,.92), rgba(11,29,58,.75))', borderLeft: '10px solid #4f8cff', borderRadius: 14, padding: '22px 40px', color: '#fff' }}>
            {lines.slice(0, 2).map((l, i) => <div key={i} style={{ fontSize: 50, fontWeight: 700, lineHeight: 1.25 }}>{l}</div>)}
            {t.reference && <div style={{ fontSize: 30, opacity: 0.8, marginTop: 6 }}>{t.reference}</div>}
          </div>
        </FadeText>
      )}
    </div>
  );
}

/** Contorno (várias sombras finas em volta), brilho e sombra do tema, juntos num text-shadow só. */
export function textShadow(st: ThemeStyle): string {
  const parts: string[] = [];
  const w = st.outline_width ?? 0;
  if (w > 0) {
    const c = st.outline_color ?? '#000000';
    for (let a = 0; a < 16; a++) {
      const r = (a / 16) * Math.PI * 2;
      parts.push(`${(Math.cos(r) * w).toFixed(1)}px ${(Math.sin(r) * w).toFixed(1)}px 0 ${c}`);
    }
  }
  if ((st.glow_size ?? 0) > 0) parts.push(`0 0 ${st.glow_size}px ${st.glow_color ?? '#ffffff'}`);
  if (st.shadow !== false) parts.push(`0 ${st.shadow_offset ?? 4}px ${st.shadow_blur ?? 24}px ${st.shadow_color ?? 'rgba(0,0,0,.65)'}`);
  return parts.length ? parts.join(', ') : 'none';
}

const COMMENT_RE = /^\s*--(.*?)--\s*$/;
/** Tira as linhas de comentário (instruções para a equipe) do texto que a igreja vê. */
export function stripComments(text: string) {
  return text.split('\n').filter((l) => !COMMENT_RE.test(l)).join('\n').replace(/^\n+|\n+$/g, '');
}
/** Retorno de palco: comentário em amarelo, sem os traços. */
function stageLines(text: string) {
  return text.split('\n').map((l, i) => {
    const c = COMMENT_RE.exec(l);
    return c ? <div key={i} style={{ color: '#facc15', fontSize: '0.6em', fontStyle: 'italic' }}>{c[1].trim()}</div> : <div key={i}>{l}</div>;
  });
}
/** Linhas normais e comentários ("--Só voz--") com o estilo de comentário do tema. */
function renderLines(text: string, st: ThemeStyle, size: number) {
  return text.split('\n').map((line, i) => {
    const c = COMMENT_RE.exec(line);
    if (!c) return <div key={i} style={{ minHeight: '0.6em' }}>{line}</div>;
    return (
      <div key={i} style={{ color: st.comment_color ?? '#facc15', fontSize: size * (st.comment_scale ?? 0.7), fontStyle: st.comment_italic === false ? 'normal' : 'italic', fontWeight: st.comment_bold === false ? 500 : 800 }}>
        --{c[1]}--
      </div>
    );
  });
}
