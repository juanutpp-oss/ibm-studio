// Chamada de voz da equipe (até ~10 pessoas): WebRTC direto entre os aparelhos (malha).
// Sinalização: tabelas voice_presence / voice_signals do Supabase com RLS (SQL 0010) — só membros ativos
// se enxergam. Demonstração: BroadcastChannel (abas/janelas do mesmo computador).
// Sem servidor TURN: em redes muito fechadas a conexão entre dois aparelhos pode falhar (ver PENDENCIAS).
import { create } from 'zustand';
import type { ID } from '@ibm/core';
import { cloudDb, useAuth } from './auth';
import { studioStore } from './react';
import { currentUser } from './selectors';
import { listenSignals, sendSignal, type Signal } from './signals';

export const VOICE_MAX = 10;
const HEARTBEAT_MS = 10_000;
const STALE_MS = 25_000;
const ICE_SERVERS: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

export interface VoicePeer { peer_id: string; user_id: ID; muted: boolean; last_seen: string }

interface VoiceState {
  watching: boolean;
  joined: boolean;
  joining: boolean;
  muted: boolean;
  /** Quem está na chamada agora (inclui eu, quando entrei). */
  peers: VoicePeer[];
  /** Estado da conexão com cada pessoa (new/connecting/connected/failed...). */
  links: Record<string, RTCPeerConnectionState>;
  /** Quem está falando agora (peer_id ou 'me'). */
  speaking: Record<string, boolean>;
  error: string | null;
}
export const useVoice = create<VoiceState>(() => ({ watching: false, joined: false, joining: false, muted: false, peers: [], links: {}, speaking: {}, error: null }));

const myPeer = (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)) as string;
export const voicePeerId = myPeer;

/* ---------------------------------------------------------------- transporte */
interface Transport {
  watch(onPresence: (p: VoicePeer) => void, onGone: (peerId: string) => void): Promise<VoicePeer[]>;
  listen(onSignal: (s: Signal) => void): void;
  announce(p: VoicePeer | null): Promise<void>;
  send(s: Signal): Promise<void>;
  stop(): void;
}

function cloudTransport(): Transport | null {
  const db = cloudDb();
  if (!db) return null;
  const channels: ReturnType<typeof db.channel>[] = [];
  const stops: (() => void)[] = [];
  return {
    async watch(onPresence, onGone) {
      const ch = db.channel(`ibm-voice-p-${myPeer.slice(0, 8)}-${Math.random().toString(36).slice(2, 6)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'voice_presence' }, (p) => {
          if (p.eventType === 'DELETE') onGone((p.old as { peer_id: string }).peer_id);
          else onPresence(p.new as VoicePeer);
        })
        .subscribe();
      channels.push(ch);
      const { data, error } = await db.from('voice_presence').select('*');
      if (error) throw new Error(/voice_presence/.test(error.message) ? 'A chamada ainda não foi ativada na nuvem: rode o SQL 0010.' : error.message);
      // Reserva: se o tempo real não avisar, confere quem está na chamada a cada 4 s.
      let known = new Set(((data ?? []) as VoicePeer[]).map((p) => p.peer_id));
      // Fora da chamada, basta conferir a cada 20 s (e nada com o app escondido): era ~0,25 consulta/s por aparelho parado.
      let tick = 0;
      const t = setInterval(async () => {
        const joined = useVoice.getState().joined;
        if (!joined && (++tick % 5 !== 0 || (typeof document !== 'undefined' && document.hidden))) return;
        const { data: now } = await db.from('voice_presence').select('*');
        if (!now) return;
        const list = now as VoicePeer[];
        for (const p of list) onPresence(p);
        const ids = new Set(list.map((p) => p.peer_id));
        for (const id of known) if (!ids.has(id) && id !== myPeer) onGone(id);
        known = ids;
      }, 4000);
      stops.push(() => clearInterval(t));
      return (data ?? []) as VoicePeer[];
    },
    listen(onSignal) {
      // Recados (oferta/resposta/ICE) só chegam a quem está na chamada: fora dela, não consulta o servidor.
      stops.push(listenSignals(myPeer, onSignal, 'ibm-voice-sig', () => { const v = useVoice.getState(); return v.joined || v.joining; }));
    },
    async announce(p) {
      const { error } = p
        ? await db.from('voice_presence').upsert({ ...p, last_seen: new Date().toISOString() })
        : await db.from('voice_presence').delete().eq('peer_id', myPeer);
      if (error) throw new Error(error.message);
    },
    async send(s) { await sendSignal(s, 'ibm-voice-sig'); },
    stop() { for (const c of channels.splice(0)) void db.removeChannel(c); for (const f of stops.splice(0)) f(); },
  };
}

function demoTransport(): Transport {
  const bc = new BroadcastChannel('ibm-voice');
  let me: VoicePeer | null = null;
  let onP: ((p: VoicePeer) => void) | null = null, onG: ((id: string) => void) | null = null, onS: ((s: Signal) => void) | null = null;
  bc.onmessage = (e: MessageEvent<{ t: string; p?: VoicePeer; id?: string; s?: Signal }>) => {
    const m = e.data;
    if (m.t === 'who' && me) bc.postMessage({ t: 'here', p: me });
    else if ((m.t === 'here') && m.p) onP?.(m.p);
    else if (m.t === 'bye' && m.id) onG?.(m.id);
    else if (m.t === 'sig' && m.s && m.s.to_peer === myPeer) onS?.(m.s);
  };
  return {
    async watch(onPresence, onGone) { onP = onPresence; onG = onGone; bc.postMessage({ t: 'who' }); return []; },
    listen(onSignal) { onS = onSignal; },
    async announce(p) {
      if (p) { me = { ...p, last_seen: new Date().toISOString() }; bc.postMessage({ t: 'here', p: me }); }
      else { me = null; bc.postMessage({ t: 'bye', id: myPeer }); }
    },
    async send(s) { bc.postMessage({ t: 'sig', s }); },
    stop() { bc.close(); },
  };
}

/* ---------------------------------------------------------------- sala */
let transport: Transport | null = null;
let local: MediaStream | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let pruner: ReturnType<typeof setInterval> | null = null;
let audioCtx: AudioContext | null = null;
const pcs = new Map<string, RTCPeerConnection>();
const pendingIce = new Map<string, RTCIceCandidateInit[]>();
const audios = new Map<string, HTMLAudioElement>();
const meters = new Map<string, () => void>();

const setPeers = (fn: (p: VoicePeer[]) => VoicePeer[]) => useVoice.setState((s) => ({ peers: fn(s.peers) }));
const isFresh = (p: VoicePeer) => p.peer_id === myPeer || Date.now() - new Date(p.last_seen).getTime() < STALE_MS;

function meter(id: string, stream: MediaStream) {
  try {
    audioCtx ??= new AudioContext();
    const src = audioCtx.createMediaStreamSource(stream);
    const an = audioCtx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    const t = setInterval(() => {
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += (v - 128) * (v - 128);
      const on = Math.sqrt(sum / buf.length) > 6;
      if (useVoice.getState().speaking[id] !== on) useVoice.setState((s) => ({ speaking: { ...s.speaking, [id]: on } }));
    }, 200);
    meters.get(id)?.();
    meters.set(id, () => { clearInterval(t); src.disconnect(); });
  } catch { /* sem indicador de fala: não é essencial */ }
}

function closePeer(id: string) {
  pcs.get(id)?.close(); pcs.delete(id); pendingIce.delete(id);
  const a = audios.get(id); if (a) { a.srcObject = null; a.remove(); audios.delete(id); }
  meters.get(id)?.(); meters.delete(id);
  useVoice.setState((s) => { const links = { ...s.links }; delete links[id]; const speaking = { ...s.speaking }; delete speaking[id]; return { links, speaking }; });
}

function createPc(peer: { peer_id: string; user_id: ID }, initiator: boolean): RTCPeerConnection {
  const me = currentUser(studioStore.getState());
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  pcs.set(peer.peer_id, pc);
  local?.getTracks().forEach((t) => pc.addTrack(t, local!));
  const send = (kind: Signal['kind'], payload: unknown) => void transport?.send({ from_peer: myPeer, to_peer: peer.peer_id, from_user: me.id, to_user: peer.user_id, kind, payload }).catch(() => {});
  // Quem oferta só manda ICE depois da oferta (senão o outro lado recebe ICE de uma conexão que ainda não existe).
  let ready = !initiator; const early: unknown[] = [];
  pc.onicecandidate = (e) => { if (!e.candidate) return; if (ready) send('ice', e.candidate.toJSON()); else early.push(e.candidate.toJSON()); };
  pc.ontrack = (e) => {
    const stream = e.streams[0] ?? new MediaStream([e.track]);
    let a = audios.get(peer.peer_id);
    if (!a) { a = document.createElement('audio'); a.autoplay = true; a.style.display = 'none'; document.body.appendChild(a); audios.set(peer.peer_id, a); }
    a.srcObject = stream;
    void a.play().catch(() => {});
    meter(peer.peer_id, stream);
  };
  pc.onconnectionstatechange = () => {
    useVoice.setState((s) => ({ links: { ...s.links, [peer.peer_id]: pc.connectionState } }));
    if (pc.connectionState === 'failed' && initiator && useVoice.getState().joined) {
      closePeer(peer.peer_id);
      setTimeout(() => { if (useVoice.getState().joined && !pcs.has(peer.peer_id)) void connectTo(peer); }, 3000);
    }
  };
  if (initiator) {
    void (async () => {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await transport?.send({ from_peer: myPeer, to_peer: peer.peer_id, from_user: me.id, to_user: peer.user_id, kind: 'offer', payload: pc.localDescription!.toJSON() }).catch(() => {});
      ready = true; for (const c of early.splice(0)) send('ice', c);
    })();
  }
  return pc;
}

/** Em cada par, quem tem o menor peer_id faz a oferta (evita os dois ligarem ao mesmo tempo). */
async function connectTo(peer: VoicePeer | { peer_id: string; user_id: ID }) {
  if (peer.peer_id === myPeer || pcs.has(peer.peer_id) || !useVoice.getState().joined) return;
  if (myPeer < peer.peer_id) createPc(peer, true);
}

async function onSignal(s: Signal) {
  if (!useVoice.getState().joined || s.to_peer !== myPeer) return;
  if (s.kind === 'offer') {
    if (pcs.has(s.from_peer)) closePeer(s.from_peer); // renegociação/reconexão: recomeça limpo
    const pc = createPc({ peer_id: s.from_peer, user_id: s.from_user }, false);
    await pc.setRemoteDescription(s.payload as RTCSessionDescriptionInit);
    for (const c of pendingIce.get(s.from_peer) ?? []) await pc.addIceCandidate(c).catch(() => {});
    pendingIce.delete(s.from_peer);
    const ans = await pc.createAnswer();
    await pc.setLocalDescription(ans);
    await transport?.send({ from_peer: myPeer, to_peer: s.from_peer, from_user: currentUser(studioStore.getState()).id, to_user: s.from_user, kind: 'answer', payload: pc.localDescription!.toJSON() });
  } else if (s.kind === 'answer') {
    const pc = pcs.get(s.from_peer);
    if (pc && pc.signalingState === 'have-local-offer') {
      await pc.setRemoteDescription(s.payload as RTCSessionDescriptionInit);
      for (const c of pendingIce.get(s.from_peer) ?? []) await pc.addIceCandidate(c).catch(() => {});
      pendingIce.delete(s.from_peer);
    }
  } else if (s.kind === 'ice') {
    const pc = pcs.get(s.from_peer);
    if (pc?.remoteDescription) await pc.addIceCandidate(s.payload as RTCIceCandidateInit).catch(() => {});
    else pendingIce.set(s.from_peer, [...(pendingIce.get(s.from_peer) ?? []), s.payload as RTCIceCandidateInit]);
  }
}

function onPresence(p: VoicePeer) {
  if (!isFresh(p)) return;
  setPeers((list) => [...list.filter((x) => x.peer_id !== p.peer_id), p]);
  void connectTo(p);
}
function onGone(id: string) {
  setPeers((list) => list.filter((x) => x.peer_id !== id));
  closePeer(id);
}

/** Começa a mostrar quem está na chamada (sem entrar). */
let transportIsCloud = false;
export async function watchVoice(): Promise<void> {
  if (useVoice.getState().watching) {
    // Começou antes do login (modo demonstração): troca para a nuvem assim que der.
    if (transportIsCloud === !!cloudDb()) return;
    const wasJoined = useVoice.getState().joined;
    unwatchVoice();
    await watchVoice();
    if (wasJoined) await joinVoice();
    return;
  }
  const cloud = cloudTransport();
  transportIsCloud = !!cloud;
  transport = cloud ?? (typeof BroadcastChannel !== 'undefined' ? demoTransport() : null);
  if (!transport) return;
  useVoice.setState({ watching: true, error: null });
  try {
    const list = await transport.watch(onPresence, onGone);
    setPeers(() => list.filter(isFresh));
    let chain = Promise.resolve();
    transport.listen((s) => { chain = chain.then(() => onSignal(s)).catch(() => {}); });
  } catch (e) {
    useVoice.setState({ error: (e as Error).message });
  }
  pruner = setInterval(() => {
    const stale = useVoice.getState().peers.filter((p) => !isFresh(p));
    for (const p of stale) onGone(p.peer_id);
  }, 5000);
}

export function unwatchVoice(): void {
  leaveVoice();
  if (pruner) clearInterval(pruner); pruner = null;
  transport?.stop(); transport = null;
  useVoice.setState({ watching: false, peers: [] });
}

export async function joinVoice(): Promise<void> {
  const st = useVoice.getState();
  if (st.joined || st.joining) return;
  await watchVoice();
  const others = useVoice.getState().peers.filter((p) => p.peer_id !== myPeer);
  if (others.length >= VOICE_MAX) { useVoice.setState({ error: `A chamada está cheia (${VOICE_MAX} pessoas).` }); return; }
  useVoice.setState({ joining: true, error: null });
  try {
    local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
  } catch (e) {
    const n = (e as DOMException).name;
    useVoice.setState({ joining: false, error: n === 'NotAllowedError' ? 'O microfone foi bloqueado. Libere o acesso ao microfone para este app e tente de novo.' : n === 'NotFoundError' ? 'Não achamos um microfone neste aparelho. Conecte um fone com microfone e toque em Entrar de novo.' : `Não consegui abrir o microfone (${n}).` });
    return;
  }
  meter('me', local);
  const me = currentUser(studioStore.getState());
  const info: VoicePeer = { peer_id: myPeer, user_id: me.id, muted: false, last_seen: new Date().toISOString() };
  useVoice.setState({ joined: true, joining: false, muted: false });
  setPeers((list) => [...list.filter((x) => x.peer_id !== myPeer), info]);
  try { await transport?.announce(info); } catch (e) { useVoice.setState({ error: (e as Error).message }); }
  heartbeat = setInterval(() => void transport?.announce({ ...info, muted: useVoice.getState().muted }).catch(() => {}), HEARTBEAT_MS);
  for (const p of others) void connectTo(p);
}

export function leaveVoice(): void {
  if (!useVoice.getState().joined && !local) return;
  if (heartbeat) clearInterval(heartbeat); heartbeat = null;
  void transport?.announce(null).catch(() => {});
  for (const id of [...pcs.keys()]) closePeer(id);
  meters.get('me')?.(); meters.delete('me');
  local?.getTracks().forEach((t) => t.stop()); local = null;
  setPeers((list) => list.filter((x) => x.peer_id !== myPeer));
  useVoice.setState({ joined: false, joining: false, muted: false, links: {}, speaking: {} });
}

export function toggleMute(): void {
  if (!local) return;
  const muted = !useVoice.getState().muted;
  local.getAudioTracks().forEach((t) => { t.enabled = !muted; });
  useVoice.setState({ muted });
  const me = currentUser(studioStore.getState());
  const info: VoicePeer = { peer_id: myPeer, user_id: me.id, muted, last_seen: new Date().toISOString() };
  setPeers((list) => list.map((x) => (x.peer_id === myPeer ? info : x)));
  void transport?.announce(info).catch(() => {});
}

if (typeof window !== 'undefined') window.addEventListener('beforeunload', () => leaveVoice());
useAuth.subscribe(() => { if (useVoice.getState().watching && transportIsCloud !== !!cloudDb()) void watchVoice(); });
