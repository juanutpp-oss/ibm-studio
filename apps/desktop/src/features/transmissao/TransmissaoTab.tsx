import { InternalVideoCard } from '../aovivo/CultoAoVivo';
import { shortcutOk } from '../../lib/shortcuts';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown, ArrowUp, Camera, Circle, Eye, EyeOff, Image as ImageIcon, Layers, Mic, MicOff, Monitor, MonitorUp, Palette, Plus, Radio, Scissors,
  Square, Trash2, Tv, Type, Wifi, WifiOff, Blend, Clapperboard, Plug,
} from 'lucide-react';
import { LAYOUTS, moveSource, newSource, type BroadcastSource, type BroadcastSourceKind } from '@ibm/core';
import { Badge, Button, Card, Input, SectionTitle, Select, Slider, cn } from '@ibm/ui';
import { addAudioInput, audioInputs, ensureCamera, hasVideo, level, listDevices, removeAudioInput, startScreen, stopVideo, unlockDeviceLabels } from './engine';
import { previewCanvas, programCanvas, setPreviewVisible, startLive, startStudio, stopLive, take, toggleRecording, useBroadcast } from './studio';
import { obs, type ObsStatus } from './obs';

const KIND: Record<BroadcastSourceKind, { label: string; icon: typeof Camera }> = {
  camera: { label: 'Câmera', icon: Camera }, screen: { label: 'Tela do PC', icon: MonitorUp }, telao: { label: 'Letra / telão', icon: Tv },
  image: { label: 'Imagem / logo', icon: ImageIcon }, text: { label: 'Letreiro', icon: Type }, color: { label: 'Cor de fundo', icon: Palette },
};

/** Coloca o canvas do motor (que não para ao trocar de menu) dentro do layout. */
function Mount({ canvas, className }: { canvas: HTMLCanvasElement; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    canvas.className = 'block h-full w-full object-contain';
    el.appendChild(canvas);
    return () => { if (canvas.parentElement === el) el.removeChild(canvas); };
  }, [canvas]);
  return <div ref={ref} className={cn('aspect-video overflow-hidden rounded-lg bg-black', className)} />;
}

function useTick(ms = 500) { const [, set] = useState(0); useEffect(() => { const t = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(t); }, [ms]); }
const hms = (ms: number) => { const s = Math.floor(ms / 1000); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':'); };

export function TransmissaoTab() {
  const b = useBroadcast();
  const [selSrc, setSelSrc] = useState<string | null>(null);
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [err, setErr] = useState('');
  useTick(1000);

  useEffect(() => { startStudio(); setPreviewVisible(true); return () => setPreviewVisible(false); }, []);
  const refreshDevices = async () => { const d = await listDevices(); setCams(d.cameras); setMics(d.mics); };
  useEffect(() => { void refreshDevices(); }, []);

  const preview = b.scenes.find((s) => s.id === b.previewId);
  const src = preview?.sources.find((s) => s.id === selSrc);
  const fail = (e: unknown) => setErr(friendlyMediaError(e));

  // liga as câmeras usadas nas cenas de prévia e programa
  useEffect(() => {
    const used = new Set(b.scenes.filter((s) => s.id === b.previewId || s.id === b.programId).flatMap((s) => s.sources.filter((x) => x.kind === 'camera' && x.visible).map((x) => x.value ?? '')));
    used.forEach((id) => { if (!hasVideo(`cam:${id}`)) ensureCamera(id || undefined).then(refreshDevices).catch(fail); });
  }, [b.scenes, b.previewId, b.programId]);

  const addSource = (kind: BroadcastSourceKind) => {
    if (!preview) return;
    const n = newSource(kind, kind === 'camera' ? { value: cams[0]?.deviceId } : {});
    b.updateScene(preview.id, (sc) => ({ ...sc, sources: [...sc.sources, n] }));
    setSelSrc(n.id);
    if (kind === 'screen') startScreen().catch(fail);
  };
  const setSrc = (p: Partial<BroadcastSource>) => preview && src && b.updateSource(preview.id, src.id, p);
  const doTake = (ms?: number) => {
    const name = take(ms);
    if (name && b.obsFollow && obs.status.connected && obs.status.scenes.includes(name)) void obs.setScene(name).catch(fail);
  };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!shortcutOk(e)) return;
      if (e.key === 'Enter') { e.preventDefault(); doTake(0); } else if (e.key === ' ') { e.preventDefault(); doTake(); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden p-3">
      {/* Prévia | Transição | Programa */}
      <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-muted"><Eye size={13} /> PRÉVIA · {preview?.name}</div>
          <Mount canvas={previewCanvas} className="ring-1 ring-line" />
        </div>
        <div className="flex flex-col gap-2">
          <Button variant="primary" onClick={() => doTake()} title="Espaço"><Blend size={15} /> Esmaecer</Button>
          <Button onClick={() => doTake(0)} title="Enter"><Scissors size={15} /> Corte</Button>
          <label className="text-center text-[10px] text-muted">duração<Select className="mt-0.5 h-7 text-xs" value={b.fadeMs} onChange={(e) => b.set({ fadeMs: +e.target.value })}>{[300, 600, 1000, 1500, 2500].map((ms) => <option key={ms} value={ms}>{ms / 1000}s</option>)}</Select></label>
        </div>
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-danger"><Radio size={13} className="animate-pulse" /> PROGRAMA · {b.scenes.find((s) => s.id === (b.transition?.to ?? b.programId))?.name}
            {b.live === 'on' && <Badge tone="danger" className="ml-auto"><Radio size={10} /> AO VIVO {hms(Date.now() - (b.liveStartedAt ?? Date.now()))}</Badge>}
            {b.recording && <Badge tone="danger" className={b.live === 'on' ? '' : 'ml-auto'}><Circle size={8} className="fill-current" /> GRAVANDO {hms(Date.now() - (b.recStartedAt ?? Date.now()))}</Badge>}
          </div>
          <Mount canvas={programCanvas} className="ring-2 ring-danger/70" />
        </div>
      </div>
      {err && <p className="flex items-center gap-2 rounded-lg bg-danger/10 px-3 py-1.5 text-xs text-danger"><span className="flex-1">{err} <span className="text-danger/80">Confira o cabo/permissão e clique de novo no botão da câmera ou da fonte.</span></span><Button size="sm" variant="ghost" aria-label="Fechar aviso" onClick={() => setErr('')}>Fechar ✕</Button></p>}

      <div className="grid min-h-0 flex-1 grid-cols-[220px_1fr_1fr_300px] gap-3">
        {/* Cenas */}
        <Card className="flex min-h-0 flex-col p-2">
          <SectionTitle right={<Button size="sm" variant="ghost" aria-label="Nova cena" onClick={() => { const n = { id: Math.random().toString(36).slice(2), name: `Cena ${b.scenes.length + 1}`, sources: [newSource('color')] }; b.set({ scenes: [...b.scenes, n], previewId: n.id }); }}><Plus size={14} /></Button>}>
            <span className="flex items-center gap-1.5"><Clapperboard size={14} /> Cenas</span>
          </SectionTitle>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {b.scenes.map((sc, i) => (
              <div key={sc.id} className={cn('group flex items-center gap-1 rounded-lg border px-2 py-1.5 text-sm', sc.id === b.previewId ? 'border-[var(--tab)] bg-[color-mix(in_oklab,var(--tab)_12%,transparent)]' : 'border-transparent hover:bg-surface-2')}>
                <span className="tabular w-4 text-[10px] text-muted">{i + 1}</span>
                <button className="min-w-0 flex-1 truncate text-left" onClick={() => { b.set({ previewId: sc.id }); setSelSrc(null); }} onDoubleClick={() => { b.set({ previewId: sc.id }); setTimeout(() => doTake(0)); }}>{sc.name}</button>
                {sc.id === b.programId && <Badge tone="danger">AR</Badge>}
                {b.scenes.length > 1 && sc.id !== b.programId && <button className="text-muted opacity-0 group-hover:opacity-100 hover:text-danger" aria-label={`Excluir ${sc.name}`} onClick={() => { if (confirm(`Excluir a cena “${sc.name}”?`)) b.set({ scenes: b.scenes.filter((x) => x.id !== sc.id), previewId: b.previewId === sc.id ? b.programId : b.previewId }); }}><Trash2 size={12} /></button>}
              </div>
            ))}
          </div>
          {preview && <Input className="mt-2 h-8 text-xs" value={preview.name} onChange={(e) => b.updateScene(preview.id, (sc) => ({ ...sc, name: e.target.value }))} aria-label="Nome da cena" />}
          <p className="mt-1 text-[10px] text-muted">Clique = prévia · duplo clique = direto no ar</p>
        </Card>

        {/* Fontes */}
        <Card className="flex min-h-0 flex-col p-2">
          <SectionTitle><span className="flex items-center gap-1.5"><Layers size={14} /> Fontes da prévia</span></SectionTitle>
          <div className="mb-2 grid grid-cols-3 gap-1">
            {(Object.keys(KIND) as BroadcastSourceKind[]).map((k) => { const I = KIND[k].icon; return <Button key={k} size="sm" className="justify-start text-[11px]" onClick={() => addSource(k)}><I size={13} />{KIND[k].label}</Button>; })}
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {[...(preview?.sources ?? [])].reverse().map((s) => { const I = KIND[s.kind].icon; return (
              <div key={s.id} className={cn('flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs', s.id === selSrc ? 'border-[var(--tab)]' : 'border-line')}>
                <I size={13} className="text-muted" />
                <button className="min-w-0 flex-1 truncate text-left" onClick={() => setSelSrc(s.id)}>{s.name}</button>
                <button aria-label="Subir" onClick={() => preview && b.updateScene(preview.id, (sc) => ({ ...sc, sources: moveSource(sc.sources, s.id, 1) }))}><ArrowUp size={12} /></button>
                <button aria-label="Descer" onClick={() => preview && b.updateScene(preview.id, (sc) => ({ ...sc, sources: moveSource(sc.sources, s.id, -1) }))}><ArrowDown size={12} /></button>
                <button aria-label={s.visible ? 'Ocultar' : 'Mostrar'} onClick={() => preview && b.updateSource(preview.id, s.id, { visible: !s.visible })}>{s.visible ? <Eye size={13} /> : <EyeOff size={13} className="text-muted" />}</button>
                <button aria-label="Remover" className="hover:text-danger" onClick={() => preview && b.updateScene(preview.id, (sc) => ({ ...sc, sources: sc.sources.filter((x) => x.id !== s.id) }))}><Trash2 size={12} /></button>
              </div>); })}
          </div>
        </Card>

        {/* Propriedades */}
        <Card className="min-h-0 space-y-2 overflow-y-auto p-3 text-xs">
          {!src ? <p className="py-6 text-center text-muted">Escolha uma fonte para ajustar posição e conteúdo.</p> : (<>
            <Input className="h-8 text-xs" value={src.name} onChange={(e) => setSrc({ name: e.target.value })} aria-label="Nome da fonte" />
            <div className="grid grid-cols-3 gap-1">{LAYOUTS.map((l) => <Button key={l.id} size="sm" className={cn('text-[11px]', JSON.stringify(l.rect) === JSON.stringify(src.rect) && 'border-[var(--tab)]')} onClick={() => setSrc({ rect: l.rect })}>{l.label}</Button>)}</div>
            <div className="grid grid-cols-2 gap-x-3">
              {(['x', 'y', 'w', 'h'] as const).map((k) => <Slider key={k} label={{ x: 'Esquerda', y: 'Topo', w: 'Largura', h: 'Altura' }[k]} min={0} max={100} value={Math.round(src.rect[k] * 100)} format={(v) => `${v}%`} onChange={(v) => setSrc({ rect: { ...src.rect, [k]: v / 100 } })} />)}
            </div>
            {src.kind === 'camera' && (<>
              <Select value={src.value ?? ''} onChange={(e) => { setSrc({ value: e.target.value }); ensureCamera(e.target.value).catch(fail); }}>
                {cams.length === 0 && <option value="">Nenhuma câmera encontrada</option>}
                {cams.map((c, i) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Câmera ${i + 1}`}</option>)}
              </Select>
              {cams.some((c) => !c.label) && <Button size="sm" onClick={() => unlockDeviceLabels().then(refreshDevices).catch(fail)}>Mostrar nomes das câmeras</Button>}
              {hasVideo(`cam:${src.value ?? ''}`) && <Button size="sm" variant="ghost" onClick={() => stopVideo(`cam:${src.value ?? ''}`)}>Desligar câmera</Button>}
            </>)}
            {src.kind === 'screen' && <div className="flex gap-1"><Button size="sm" onClick={() => startScreen().catch(fail)}><Monitor size={13} /> Capturar tela/janela</Button>{hasVideo('screen') && <Button size="sm" variant="ghost" onClick={() => stopVideo('screen')}>Parar</Button>}</div>}
            {src.kind === 'telao' && <Select value={src.style} onChange={(e) => setSrc({ style: e.target.value as 'lower' | 'full' })}><option value="lower">Letra embaixo (sobre a câmera)</option><option value="full">Igual ao telão (fundo + texto + PDF)</option></Select>}
            {src.kind === 'image' && <input type="file" accept="image/*" className="text-[11px]" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 3e6) { setErr('Imagem muito grande (máx. 3 MB).'); return; } const r = new FileReader(); r.onload = () => setSrc({ value: String(r.result), name: f.name }); r.readAsDataURL(f); }} />}
            {src.kind === 'text' && (<>
              <Input className="h-8 text-xs" value={src.value ?? ''} onChange={(e) => setSrc({ value: e.target.value })} placeholder="Texto do letreiro" />
              <div className="flex items-center gap-2">Cor <input type="color" value={src.color ?? '#ffffff'} onChange={(e) => setSrc({ color: e.target.value })} />
                Fundo <Select className="h-7 text-xs" value={src.background ?? 'transparent'} onChange={(e) => setSrc({ background: e.target.value })}><option value="transparent">Sem fundo</option><option value="rgba(15,23,42,0.75)">Escuro</option><option value="rgba(79,140,255,0.85)">Azul</option><option value="rgba(220,38,38,0.85)">Vermelho</option></Select></div>
              <Slider label="Tamanho" min={50} max={200} value={Math.round((src.fontScale ?? 1) * 100)} format={(v) => `${v}%`} onChange={(v) => setSrc({ fontScale: v / 100 })} />
            </>)}
            {src.kind === 'color' && <div className="flex items-center gap-2">Cor <input type="color" value={src.value ?? '#000000'} onChange={(e) => setSrc({ value: e.target.value })} /></div>}
          </>)}
        </Card>

        {/* Áudio, gravação e OBS */}
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
          <LiveCard />
          <Card className="space-y-2 p-3">
            <Button variant={b.recording ? 'danger' : 'primary'} className="w-full justify-center" onClick={() => void toggleRecording()}>{b.recording ? <><Square size={14} className="fill-current" /> Parar gravação</> : <><Circle size={14} className="fill-current" /> Gravar o programa</>}</Button>
            {b.recInfo && <p className="text-[11px] break-all text-muted">{b.recInfo}</p>}
            <p className="text-[10px] text-muted">Continua gravando se você trocar de menu. Salva em Vídeos › IBM Studio.</p>
          </Card>
          <AudioMixer mics={mics} onError={fail} onDevices={refreshDevices} />
          <ObsPanel onError={fail} />
          <InternalVideoCard />
        </div>
      </div>
    </div>
  );
}

function AudioMixer({ mics, onError, onDevices }: { mics: MediaDeviceInfo[]; onError: (e: unknown) => void; onDevices: () => void }) {
  const [, force] = useState(0);
  const meters = useRef<Record<string, HTMLDivElement | null>>({});
  useEffect(() => {
    let raf = 0;
    const loop = () => { audioInputs.forEach((a, id) => { const el = meters.current[id]; if (el) el.style.width = `${Math.round(Math.sqrt(level(a)) * 100)}%`; }); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, []);
  const free = mics.filter((m) => !audioInputs.has(m.deviceId));
  return (
    <Card className="space-y-2 p-3">
      <SectionTitle><span className="flex items-center gap-1.5"><Mic size={14} /> Áudio da transmissão</span></SectionTitle>
      {[...audioInputs.values()].map((a) => (
        <div key={a.id} className="space-y-1">
          <div className="flex items-center gap-1.5 text-[11px]"><span className="min-w-0 flex-1 truncate">{a.label}</span>
            <button aria-label="Mudo" onClick={() => { a.gain.gain.value = a.gain.gain.value > 0 ? 0 : 1; force((n) => n + 1); }}>{a.gain.gain.value > 0 ? <Mic size={13} /> : <MicOff size={13} className="text-danger" />}</button>
            <button aria-label="Remover" onClick={() => { removeAudioInput(a.id); force((n) => n + 1); }}><Trash2 size={12} /></button></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-3"><div ref={(el) => { meters.current[a.id] = el; }} className="h-full bg-gradient-to-r from-ok via-warn to-danger transition-[width] duration-75" style={{ width: 0 }} /></div>
          <input type="range" min={0} max={200} defaultValue={a.gain.gain.value * 100} className="w-full accent-[var(--tab)]" onChange={(e) => { a.gain.gain.value = +e.target.value / 100; }} aria-label={`Volume ${a.label}`} />
        </div>
      ))}
      {audioInputs.size === 0 && <p className="text-[11px] text-muted">Adicione a saída da mesa de som (interface USB) ou um microfone.</p>}
      <Select className="h-8 text-xs" value="" onChange={(e) => { const m = mics.find((x) => x.deviceId === e.target.value); if (m) addAudioInput(m.deviceId, m.label || 'Entrada de áudio').then(() => { force((n) => n + 1); onDevices(); }).catch(onError); }}>
        <option value="">+ Adicionar entrada de áudio…</option>
        {free.map((m, i) => <option key={m.deviceId} value={m.deviceId}>{m.label || `Entrada ${i + 1}`}</option>)}
      </Select>
    </Card>
  );
}

function ObsPanel({ onError }: { onError: (e: unknown) => void }) {
  const b = useBroadcast();
  const [st, setSt] = useState<ObsStatus>(obs.status);
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState(b.obsPassword);
  useEffect(() => { obs.onChange = setSt; return () => { obs.onChange = undefined; }; }, []);
  const connect = async () => { setBusy(true); try { b.set({ obsPassword: pw }); await obs.connect(b.obsUrl, pw); } catch (e) { onError(e); } finally { setBusy(false); } };
  return (
    <Card className="space-y-2 p-3">
      <SectionTitle right={<Badge tone={st.connected ? 'ok' : 'neutral'}>{st.connected ? <><Wifi size={11} /> conectado</> : <><WifiOff size={11} /> desligado</>}</Badge>}>
        <span className="flex items-center gap-1.5"><Plug size={14} /> OBS Studio</span>
      </SectionTitle>
      {!st.connected ? (<>
        <Input className="h-8 text-xs" value={b.obsUrl} onChange={(e) => b.set({ obsUrl: e.target.value })} aria-label="Endereço do OBS" />
        <Input className="h-8 text-xs" type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Senha do WebSocket (se tiver)" />
        <Button size="sm" className="w-full justify-center" disabled={busy} onClick={connect}>Conectar ao OBS</Button>
        <p className="text-[10px] text-muted">No OBS: Ferramentas › Configurações do servidor WebSocket › Ativar. A senha não fica salva.</p>
      </>) : (<>
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="sm" variant={st.streaming ? 'danger' : 'success'} onClick={() => { if (!st.streaming || confirm('Encerrar a transmissão ao vivo no OBS?')) obs.toggleStream().catch(onError); }}><Radio size={13} /> {st.streaming ? 'Encerrar live' : 'Iniciar live'}</Button>
          <Button size="sm" variant={st.recording ? 'danger' : 'secondary'} onClick={() => obs.toggleRecord().catch(onError)}><Circle size={12} className="fill-current" /> {st.recording ? 'Parar grav.' : 'Gravar no OBS'}</Button>
        </div>
        <div className="max-h-40 space-y-1 overflow-y-auto">
          {st.scenes.map((n) => <button key={n} onClick={() => obs.setScene(n).catch(onError)} className={cn('w-full rounded-md border px-2 py-1 text-left text-xs', n === st.program ? 'border-danger bg-danger/10 font-semibold' : 'border-line hover:bg-surface-2')}>{n}</button>)}
        </div>
        <label className="flex items-center gap-1.5 text-[11px]"><input type="checkbox" checked={b.obsFollow} onChange={(e) => b.set({ obsFollow: e.target.checked })} /> Trocar a cena do OBS junto (mesmo nome)</label>
        <Button size="sm" variant="ghost" onClick={() => obs.disconnect()}>Desconectar</Button>
      </>)}
    </Card>
  );
}

const DESTINOS = [
  { id: 'yt', label: 'YouTube', url: 'rtmp://a.rtmp.youtube.com/live2' },
  { id: 'yts', label: 'YouTube (seguro, RTMPS)', url: 'rtmps://a.rtmps.youtube.com:443/live2' },
  { id: 'fb', label: 'Facebook', url: 'rtmps://live-api-s.facebook.com:443/rtmp/' },
];
const stat = (line: string, k: string) => new RegExp(`${k}=\\s*([^\\s]+)`).exec(line)?.[1];

function LiveCard() {
  const b = useBroadcast();
  const [showKey, setShowKey] = useState(false);
  const preset = DESTINOS.find((d) => d.url === b.liveServer)?.id ?? 'custom';
  const on = b.live === 'on', busy = b.live === 'starting' || b.live === 'stopping';
  const speed = parseFloat(stat(b.liveStats, 'speed') ?? '1');
  const slow = on && (b.liveBacklog > 4_000_000 || (speed > 0 && speed < 0.93));
  return (
    <Card className={cn('space-y-2 p-3', on && 'ring-2 ring-danger/60')}>
      <SectionTitle right={on ? <Badge tone="danger"><Radio size={11} className="animate-pulse" /> AO VIVO</Badge> : undefined}>
        <span className="flex items-center gap-1.5"><Radio size={14} /> Live direto (sem OBS)</span>
      </SectionTitle>
      {!on && !busy && (<>
        <Select className="h-8 text-xs" value={preset} onChange={(e) => { const d = DESTINOS.find((x) => x.id === e.target.value); b.set({ liveServer: d ? d.url : '' }); }}>
          {DESTINOS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          <option value="custom">Outro servidor (RTMP)</option>
        </Select>
        {preset === 'custom' && <Input className="h-8 text-xs" value={b.liveServer} onChange={(e) => b.set({ liveServer: e.target.value })} placeholder="rtmp://servidor/app" />}
        <div className="flex gap-1">
          <Input className="h-8 flex-1 text-xs" type={showKey ? 'text' : 'password'} value={b.liveKey} onChange={(e) => b.set({ liveKey: e.target.value })} placeholder="Chave de transmissão (stream key)" aria-label="Chave de transmissão" />
          <Button size="sm" variant="ghost" onClick={() => setShowKey((v) => !v)} aria-label={showKey ? 'Esconder chave' : 'Mostrar chave'}>{showKey ? <EyeOff size={13} /> : <Eye size={13} />}</Button>
        </div>
        <Select className="h-8 text-xs" value={b.liveKbps} onChange={(e) => b.set({ liveKbps: +e.target.value })} aria-label="Qualidade">
          <option value={2500}>720p · leve (2,5 Mbps de upload)</option>
          <option value={4500}>720p · normal (4,5 Mbps)</option>
          <option value={6000}>720p · alta (6 Mbps)</option>
        </Select>
      </>)}
      {(on || busy) && (
        <div className="space-y-1 text-[11px]">
          <div className="grid grid-cols-3 gap-1 text-center">
            <div className="rounded-md bg-surface-2 p-1"><div className="text-muted">tempo</div><b className="tabular">{on ? hms(Date.now() - (b.liveStartedAt ?? Date.now())) : '—'}</b></div>
            <div className="rounded-md bg-surface-2 p-1"><div className="text-muted">envio</div><b className="tabular">{stat(b.liveStats, 'bitrate')?.replace('kbits/s', ' kb/s') ?? '—'}</b></div>
            <div className="rounded-md bg-surface-2 p-1"><div className="text-muted">ritmo</div><b className={cn('tabular', slow && 'text-warn')}>{stat(b.liveStats, 'speed') ?? '—'}</b></div>
          </div>
          {slow && <p className="rounded-md bg-warn/10 p-1.5 text-warn">A internet não está dando conta. Escolha a qualidade “leve” na próxima live, ou feche outros usos da rede.</p>}
          {b.live === 'starting' && <p className="text-muted">{b.liveStats}</p>}
          {on && b.liveEncoder && <p className="text-muted">Codificador: {b.liveEncoder}</p>}
        </div>
      )}
      <Button variant={on ? 'danger' : 'success'} className="w-full justify-center" disabled={busy}
        onClick={() => { if (on) { if (confirm('Encerrar a live?')) void stopLive(); } else void startLive(); }}>
        {busy ? (b.live === 'starting' ? 'Conectando...' : 'Encerrando...') : on ? <><Square size={13} className="fill-current" /> Encerrar live</> : <><Radio size={14} /> Iniciar live</>}
      </Button>
      {b.liveError && <p className="text-[11px] break-words text-danger">{b.liveError}</p>}
      {!on && <p className="text-[10px] text-muted">A chave fica salva só neste computador. Ela está no painel de live do YouTube ou do Facebook (“chave de transmissão”).</p>}
    </Card>
  );
}

/** Erros do navegador (câmera, microfone, tela) em português, com o que fazer. */
export function friendlyMediaError(e: unknown): string {
  const name = (e as { name?: string })?.name ?? '';
  const msg = (e as Error)?.message || String(e);
  if (name === 'NotFoundError' || /device not found/i.test(msg)) return 'Nenhuma câmera ou microfone encontrado. Confira se está ligado no computador e tente de novo.';
  if (name === 'NotAllowedError' || /permission denied/i.test(msg)) return 'O acesso foi negado. Libere a câmera, o microfone ou a tela nas permissões do sistema e tente de novo.';
  if (name === 'NotReadableError' || /could not start|in use/i.test(msg)) return 'O aparelho está sendo usado por outro programa (ex.: OBS, Zoom). Feche-o e tente de novo.';
  if (name === 'OverconstrainedError') return 'Este aparelho não aceita a resolução pedida. Escolha outra qualidade.';
  if (name === 'AbortError') return 'A captura foi cancelada.';
  return `Não foi possível iniciar: ${msg}`;
}

