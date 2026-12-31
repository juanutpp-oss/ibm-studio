// Vídeo interno do culto (ex.: para a sala do Ministério Infantil): o PC da Transmissão manda a imagem de uma câmera
// direto para cada aparelho que está assistindo (WebRTC, sem passar pela live pública nem pela Projeção).
// Sinalização: a mesma tabela voice_signals da chamada (SQL 0010), com identificadores próprios ("vid-…").
// Sem servidor TURN: funciona bem na mesma rede (Wi-Fi da igreja); entre redes muito fechadas pode falhar.
// Se o vídeo cair, a liturgia (liveService) continua funcionando: são independentes.
import { create } from 'zustand';
import type { ID } from '@ibm/core';
import { studioStore } from './react';
import { publishLive, useLiveStatus } from './liveService';
import { listenSignals, sendSignal, type Signal } from './signals';

const ICE_SERVERS: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
/** Cada espectador custa um envio no PC da Transmissão: limite para não pesar a rede/upload. */
export const VIDEO_MAX_VIEWERS = 8;
const MAX_BITRATE = 900_000; // ~0,9 Mbit/s por espectador (bom para celular/TV pequena)

const rid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const myPeer = `vid-${rid()}`;

type Unlisten = () => void;
const listen = (onSignal: (s: Signal) => void): Unlisten => listenSignals(myPeer, onSignal, 'ibm-video');
async function send(s: Omit<Signal, 'from_peer' | 'from_user'>): Promise<void> {
  await sendSignal({ ...s, from_peer: myPeer, from_user: studioStore.getState().currentUserId }, 'ibm-video');
}

/* ---------------------------------------------------------------- quem manda (PC da Transmissão) */
interface SenderState { on: boolean; viewers: number; error: string | null; deviceLabel: string }
export const useVideoSender = create<SenderState>(() => ({ on: false, viewers: 0, error: null, deviceLabel: '' }));

let senderStream: MediaStream | null = null;
let senderUnlisten: Unlisten | null = null;
const senderPcs = new Map<string, RTCPeerConnection>();

function countViewers() {
  useVideoSender.setState({ viewers: [...senderPcs.values()].filter((p) => p.connectionState === 'connected').length });
}

const PREF = 'ibm-internal-video';
interface VideoPref { on: boolean; deviceId: string; label: string }
const readPref = (): VideoPref => { try { return { on: false, deviceId: '', label: '', ...JSON.parse(localStorage.getItem(PREF) ?? '{}') }; } catch { return { on: false, deviceId: '', label: '' }; } };
const writePref = (p: Partial<VideoPref>) => { try { localStorage.setItem(PREF, JSON.stringify({ ...readPref(), ...p })); } catch { /* sem armazenamento */ } };

/**
 * Abre a câmera escolhida. O Windows às vezes troca o identificador da câmera (atualização, outra porta USB):
 * aí procura pelo nome e, por último, usa a câmera padrão — em vez de falhar e deixar todo mundo em "Conectando…".
 */
async function openCamera(deviceId: string, label: string): Promise<{ stream: MediaStream; fallback: boolean }> {
  const md = navigator.mediaDevices;
  const tryOpen = (id?: string) => md.getUserMedia({
    video: id ? { deviceId: { exact: id }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 25 } } : { width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: true, // o áudio do culto vai junto (o espectador escolhe se escuta)
  }).catch(() => md.getUserMedia({ video: id ? { deviceId: { exact: id } } : true, audio: false }));
  if (deviceId) {
    try { return { stream: await tryOpen(deviceId), fallback: false }; } catch { /* identificador mudou? */ }
    if (label) {
      const same = (await md.enumerateDevices().catch(() => [])).find((d) => d.kind === 'videoinput' && d.label === label);
      if (same) { try { return { stream: await tryOpen(same.deviceId), fallback: false }; } catch { /* segue */ } }
    }
  }
  return { stream: await tryOpen(), fallback: !!deviceId };
}

/** Começa a mandar o vídeo de uma câmera/placa de captura (ou da câmera virtual do OBS). */
export async function startVideoSender(deviceId?: string, label = ''): Promise<void> {
  await stopVideoSender(false);
  let fallback = false;
  try {
    const r = await openCamera(deviceId ?? '', label || readPref().label);
    senderStream = r.stream; fallback = r.fallback;
  } catch (e) {
    useVideoSender.setState({ error: `Não consegui abrir a câmera: ${(e as Error).message}. Veja se outro programa (OBS, Zoom) está usando a câmera.` });
    return;
  }
  const track = senderStream.getVideoTracks()[0];
  const name = track?.label ?? 'Câmera';
  writePref({ on: true, deviceId: track?.getSettings().deviceId ?? deviceId ?? '', label: name });
  // Câmera desconectada / driver reiniciado: tenta abrir de novo sozinho (sem deixar quem assiste no escuro).
  const mine = senderStream;
  track?.addEventListener('ended', () => {
    if (senderStream !== mine) return;
    useVideoSender.setState({ error: 'A câmera parou (desconectada?). Tentando religar…' });
    setTimeout(() => { if (senderStream === mine) void startVideoSender(readPref().deviceId, readPref().label); }, 3000);
  });
  // Um recado de cada vez por espectador: o ICE não pode chegar antes da oferta ser aplicada.
  const queues = new Map<string, Promise<void>>();
  senderUnlisten = listen((s) => { queues.set(s.from_peer, (queues.get(s.from_peer) ?? Promise.resolve()).then(() => onViewerSignal(s))); });
  useVideoSender.setState({ on: true, error: fallback ? `A câmera escolhida não foi encontrada: usando "${name}". Escolha outra se precisar.` : null, deviceLabel: name, viewers: 0 });
  await publishLive({ video_peer: myPeer, video_user: studioStore.getState().currentUserId });
}

let resumed = false;
/**
 * Ao abrir o app no PC da Transmissão: se o vídeo interno estava ligado quando o app fechou/recarregou, religa sozinho.
 * (Antes, o endereço antigo ficava gravado e quem assistia ficava preso em "Conectando ao vídeo do culto…".)
 */
export function resumeVideoSender(): void {
  if (resumed || typeof navigator === 'undefined' || !navigator.mediaDevices) return;
  resumed = true;
  const p = readPref();
  if (p.on) void startVideoSender(p.deviceId || undefined, p.label);
}

/** Câmera preferida do vídeo interno (para o seletor). */
export const videoSenderPref = (): { deviceId: string; label: string } => { const p = readPref(); return { deviceId: p.deviceId, label: p.label }; };

if (typeof window !== 'undefined') {
  // Fechando o app: avisa que este vídeo acabou (melhor esforço; se não der tempo, o espectador mostra "não responde").
  window.addEventListener('pagehide', () => { if (senderStream && useLiveStatus.getState().status.video_peer === myPeer) void publishLive({ video_peer: null, video_user: null }); });
}

async function onViewerSignal(s: Signal) {
  if (!senderStream) return;
  try {
    if (s.kind === 'offer') {
      senderPcs.get(s.from_peer)?.close();
      if (senderPcs.size >= VIDEO_MAX_VIEWERS) return; // lotado: o espectador mostra "tentando…" e tenta depois
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      senderPcs.set(s.from_peer, pc);
      pc.onicecandidate = (e) => { if (e.candidate) void send({ to_peer: s.from_peer, to_user: s.from_user, kind: 'ice', payload: e.candidate.toJSON() }).catch(() => {}); };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') { pc.close(); if (senderPcs.get(s.from_peer) === pc) senderPcs.delete(s.from_peer); }
        countViewers();
      };
      for (const t of senderStream.getTracks()) {
        const sender = pc.addTrack(t, senderStream);
        if (t.kind === 'video') {
          const p = sender.getParameters();
          p.encodings = [{ ...(p.encodings?.[0] ?? {}), maxBitrate: MAX_BITRATE }];
          sender.setParameters(p).catch(() => {});
        }
      }
      await pc.setRemoteDescription(s.payload as RTCSessionDescriptionInit);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await send({ to_peer: s.from_peer, to_user: s.from_user, kind: 'answer', payload: pc.localDescription!.toJSON() });
    } else if (s.kind === 'ice') {
      const pc = senderPcs.get(s.from_peer);
      if (pc?.remoteDescription) await pc.addIceCandidate(s.payload as RTCIceCandidateInit).catch(() => {});
    }
  } catch (e) {
    useVideoSender.setState({ error: (e as Error).message });
  }
}

export async function stopVideoSender(announce = true): Promise<void> {
  if (announce) writePref({ on: false });
  senderUnlisten?.(); senderUnlisten = null;
  for (const pc of senderPcs.values()) pc.close();
  senderPcs.clear();
  senderStream?.getTracks().forEach((t) => t.stop());
  senderStream = null;
  useVideoSender.setState({ on: false, viewers: 0 });
  if (announce && useLiveStatus.getState().status.video_peer === myPeer) await publishLive({ video_peer: null, video_user: null });
}

/* ---------------------------------------------------------------- quem assiste */
export type ViewerLink = 'off' | 'connecting' | 'connected' | 'failed' | 'noanswer';
interface ViewerState { link: ViewerLink; stream: MediaStream | null; /** A imagem é a câmera deste aparelho (não toca o áudio, para não microfonar). */ local?: boolean }
export const useVideoViewer = create<ViewerState>(() => ({ link: 'off', stream: null, local: false }));

let viewerPc: RTCPeerConnection | null = null;
let viewerUnlisten: Unlisten | null = null;
let viewerTarget: { peer: string; user: ID } | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retries = 0;
let everConnected = false;

function closeViewer() {
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  viewerUnlisten?.(); viewerUnlisten = null;
  viewerPc?.close(); viewerPc = null;
}

async function connectViewer() {
  closeViewer();
  const target = viewerTarget;
  if (!target) { useVideoViewer.setState({ link: 'off', stream: null }); return; }
  if (useVideoViewer.getState().link !== 'noanswer') useVideoViewer.setState({ link: 'connecting' });
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  viewerPc = pc;
  pc.addTransceiver('video', { direction: 'recvonly' });
  pc.addTransceiver('audio', { direction: 'recvonly' });
  const stream = new MediaStream();
  pc.ontrack = (e) => { stream.addTrack(e.track); useVideoViewer.setState({ stream }); };
  // ICE só depois da oferta gravada (senão chega antes e o PC da Transmissão descarta).
  let offerSent = false; const early: RTCIceCandidateInit[] = [];
  const sendIce = (c: RTCIceCandidateInit) => void send({ to_peer: target.peer, to_user: target.user, kind: 'ice', payload: c }).catch(() => {});
  pc.onicecandidate = (e) => { if (!e.candidate) return; if (offerSent) sendIce(e.candidate.toJSON()); else early.push(e.candidate.toJSON()); };
  pc.onconnectionstatechange = () => {
    if (viewerPc !== pc) return;
    if (pc.connectionState === 'connected') { retries = 0; everConnected = true; useVideoViewer.setState({ link: 'connected', stream }); }
    if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') scheduleRetry();
  };
  let chain = Promise.resolve();
  viewerUnlisten = listen((s) => {
    if (viewerPc !== pc || s.from_peer !== target.peer) return;
    chain = chain.then(async () => {
      if (s.kind === 'answer' && pc.signalingState === 'have-local-offer') await pc.setRemoteDescription(s.payload as RTCSessionDescriptionInit).catch(() => scheduleRetry());
      if (s.kind === 'ice') await pc.addIceCandidate(s.payload as RTCIceCandidateInit).catch(() => {});
    });
  });
  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await send({ to_peer: target.peer, to_user: target.user, kind: 'offer', payload: pc.localDescription!.toJSON() });
    offerSent = true; early.splice(0).forEach(sendIce);
  } catch { scheduleRetry(); return; }
  // Sem resposta em 15 s (PC lotado, fora do ar): tenta de novo.
  setTimeout(() => { if (viewerPc === pc && pc.connectionState !== 'connected') scheduleRetry(); }, 15_000);
}

function scheduleRetry() {
  if (retryTimer || !viewerTarget) return;
  // Nunca conectou depois de várias tentativas: o PC da Transmissão provavelmente fechou/recarregou o app.
  useVideoViewer.setState({ link: retries >= 2 && !everConnected ? 'noanswer' : 'failed' });
  const wait = Math.min(30_000, 2_000 * 2 ** retries++);
  retryTimer = setTimeout(() => { retryTimer = null; void connectViewer(); }, wait);
}

/** Assiste ao vídeo de quem está mandando agora (chamar quando video_peer mudar; null para parar). */
export function watchVideo(peer: string | null, user: ID | null): void {
  // Este mesmo aparelho é quem manda o vídeo: mostra a câmera direto (não dá para ligar para si mesmo).
  if (peer && peer === myPeer) {
    closeViewer(); viewerTarget = null;
    useVideoViewer.setState({ link: senderStream ? 'connected' : 'connecting', stream: senderStream, local: true });
    return;
  }
  if (useVideoViewer.getState().local) useVideoViewer.setState({ local: false, stream: null, link: 'off' });
  const same = viewerTarget?.peer === peer;
  viewerTarget = peer && user ? { peer, user } : null;
  if (same && viewerPc) return;
  retries = 0; everConnected = false;
  if (!viewerTarget) { closeViewer(); useVideoViewer.setState({ link: 'off', stream: null }); return; }
  void connectViewer();
}
