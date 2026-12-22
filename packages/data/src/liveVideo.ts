// Vídeo interno do culto (ex.: para a sala do Ministério Infantil): o PC da Transmissão manda a imagem de uma câmera
// direto para cada aparelho que está assistindo (WebRTC, sem passar pela live pública nem pela Projeção).
// Sinalização: a mesma tabela voice_signals da chamada (SQL 0010), com identificadores próprios ("vid-…").
// Sem servidor TURN: funciona bem na mesma rede (Wi-Fi da igreja); entre redes muito fechadas pode falhar.
// Se o vídeo cair, a liturgia (liveService) continua funcionando: são independentes.
import { create } from 'zustand';
import type { ID } from '@ibm/core';
import { cloudDb } from './auth';
import { studioStore } from './react';
import { publishLive, useLiveStatus } from './liveService';

const ICE_SERVERS: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
/** Cada espectador custa um envio no PC da Transmissão: limite para não pesar a rede/upload. */
export const VIDEO_MAX_VIEWERS = 8;
const MAX_BITRATE = 900_000; // ~0,9 Mbit/s por espectador (bom para celular/TV pequena)

const rid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const myPeer = `vid-${rid()}`;

interface Signal { from_peer: string; to_peer: string; from_user: ID; to_user: ID; kind: 'offer' | 'answer' | 'ice'; payload: unknown }

/* ---------------------------------------------------------------- transporte */
type Unlisten = () => void;
function listen(onSignal: (s: Signal) => void): Unlisten {
  const db = cloudDb();
  if (db) {
    const ch = db.channel(`ibm-video-${myPeer.slice(4, 12)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'voice_signals', filter: `to_peer=eq.${myPeer}` }, (p) => onSignal(p.new as Signal))
      .subscribe();
    return () => void db.removeChannel(ch);
  }
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const bc = new BroadcastChannel('ibm-video');
  bc.onmessage = (e: MessageEvent<Signal>) => { if (e.data.to_peer === myPeer) onSignal(e.data); };
  return () => bc.close();
}
let demoBc: BroadcastChannel | null = null;
async function send(s: Omit<Signal, 'from_peer' | 'from_user'>): Promise<void> {
  const full: Signal = { ...s, from_peer: myPeer, from_user: studioStore.getState().currentUserId };
  const db = cloudDb();
  if (db) {
    const { error } = await db.from('voice_signals').insert(full);
    if (error) throw new Error(/voice_signals/.test(error.message) ? 'O vídeo interno usa as tabelas da chamada: rode o SQL 0010.' : error.message);
    return;
  }
  demoBc ??= typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ibm-video') : null;
  demoBc?.postMessage(full);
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

/** Começa a mandar o vídeo de uma câmera/placa de captura (ou da câmera virtual do OBS). */
export async function startVideoSender(deviceId?: string): Promise<void> {
  await stopVideoSender(false);
  try {
    senderStream = await navigator.mediaDevices.getUserMedia({
      video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 25 } } : { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: true, // o áudio do culto vai junto (o espectador escolhe se escuta)
    }).catch(() => navigator.mediaDevices.getUserMedia({ video: deviceId ? { deviceId: { exact: deviceId } } : true, audio: false }));
  } catch (e) {
    useVideoSender.setState({ error: `Não consegui abrir a câmera: ${(e as Error).message}` });
    return;
  }
  const label = senderStream.getVideoTracks()[0]?.label ?? 'Câmera';
  senderUnlisten = listen((s) => void onViewerSignal(s));
  useVideoSender.setState({ on: true, error: null, deviceLabel: label, viewers: 0 });
  await publishLive({ video_peer: myPeer, video_user: studioStore.getState().currentUserId });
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
      await senderPcs.get(s.from_peer)?.addIceCandidate(s.payload as RTCIceCandidateInit).catch(() => {});
    }
  } catch (e) {
    useVideoSender.setState({ error: (e as Error).message });
  }
}

export async function stopVideoSender(announce = true): Promise<void> {
  senderUnlisten?.(); senderUnlisten = null;
  for (const pc of senderPcs.values()) pc.close();
  senderPcs.clear();
  senderStream?.getTracks().forEach((t) => t.stop());
  senderStream = null;
  useVideoSender.setState({ on: false, viewers: 0 });
  if (announce && useLiveStatus.getState().status.video_peer === myPeer) await publishLive({ video_peer: null, video_user: null });
}

/* ---------------------------------------------------------------- quem assiste */
export type ViewerLink = 'off' | 'connecting' | 'connected' | 'failed';
interface ViewerState { link: ViewerLink; stream: MediaStream | null }
export const useVideoViewer = create<ViewerState>(() => ({ link: 'off', stream: null }));

let viewerPc: RTCPeerConnection | null = null;
let viewerUnlisten: Unlisten | null = null;
let viewerTarget: { peer: string; user: ID } | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retries = 0;

function closeViewer() {
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  viewerUnlisten?.(); viewerUnlisten = null;
  viewerPc?.close(); viewerPc = null;
}

async function connectViewer() {
  closeViewer();
  const target = viewerTarget;
  if (!target) { useVideoViewer.setState({ link: 'off', stream: null }); return; }
  useVideoViewer.setState({ link: 'connecting' });
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  viewerPc = pc;
  pc.addTransceiver('video', { direction: 'recvonly' });
  pc.addTransceiver('audio', { direction: 'recvonly' });
  const stream = new MediaStream();
  pc.ontrack = (e) => { stream.addTrack(e.track); useVideoViewer.setState({ stream }); };
  pc.onicecandidate = (e) => { if (e.candidate) void send({ to_peer: target.peer, to_user: target.user, kind: 'ice', payload: e.candidate.toJSON() }).catch(() => {}); };
  pc.onconnectionstatechange = () => {
    if (viewerPc !== pc) return;
    if (pc.connectionState === 'connected') { retries = 0; useVideoViewer.setState({ link: 'connected', stream }); }
    if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') scheduleRetry();
  };
  viewerUnlisten = listen((s) => {
    if (viewerPc !== pc || s.from_peer !== target.peer) return;
    if (s.kind === 'answer') void pc.setRemoteDescription(s.payload as RTCSessionDescriptionInit).catch(() => scheduleRetry());
    if (s.kind === 'ice') void pc.addIceCandidate(s.payload as RTCIceCandidateInit).catch(() => {});
  });
  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await send({ to_peer: target.peer, to_user: target.user, kind: 'offer', payload: pc.localDescription!.toJSON() });
  } catch { scheduleRetry(); return; }
  // Sem resposta em 15 s (PC lotado, fora do ar): tenta de novo.
  setTimeout(() => { if (viewerPc === pc && pc.connectionState !== 'connected') scheduleRetry(); }, 15_000);
}

function scheduleRetry() {
  if (retryTimer || !viewerTarget) return;
  useVideoViewer.setState({ link: 'failed' });
  const wait = Math.min(30_000, 2_000 * 2 ** retries++);
  retryTimer = setTimeout(() => { retryTimer = null; void connectViewer(); }, wait);
}

/** Assiste ao vídeo de quem está mandando agora (chamar quando video_peer mudar; null para parar). */
export function watchVideo(peer: string | null, user: ID | null): void {
  const same = viewerTarget?.peer === peer;
  viewerTarget = peer && user ? { peer, user } : null;
  if (same && viewerPc) return;
  retries = 0;
  if (!viewerTarget) { closeViewer(); useVideoViewer.setState({ link: 'off', stream: null }); return; }
  void connectViewer();
}
