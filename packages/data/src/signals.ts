// Recados entre aparelhos (oferta/resposta/ICE do WebRTC) pela tabela voice_signals (SQL 0010).
// Tempo real do Supabase + uma checagem a cada ~1,5 s como reserva: se o tempo real não entregar
// (publicação não ativada, rede que corta WebSocket, aba em segundo plano), o recado chega mesmo assim.
// Cada recado é entregue uma vez só (pelo id).
import type { ID } from '@ibm/core';
import { cloudDb } from './auth';

export interface Signal { id?: number; from_peer: string; to_peer: string; from_user: ID; to_user: ID; kind: 'offer' | 'answer' | 'ice'; payload: unknown }

const POLL_MS = 1500;
let seq = 0;

/** Escuta os recados mandados para `peer`. Devolve a função que para de escutar. */
/** `active`: só consulta o servidor enquanto der verdade (ex.: só durante a chamada). O tempo real continua ligado. */
export function listenSignals(peer: string, onSignal: (s: Signal) => void, demoChannel: string, active: () => boolean = () => true): () => void {
  const db = cloudDb();
  if (!db) {
    if (typeof BroadcastChannel === 'undefined') return () => {};
    const bc = new BroadcastChannel(demoChannel);
    bc.onmessage = (e: MessageEvent<Signal>) => { if (e.data.to_peer === peer) onSignal(e.data); };
    return () => bc.close();
  }
  const seen = new Set<number>();
  let lastId = 0;
  let alive = true;
  const deliver = (s: Signal) => {
    if (!alive || s.to_peer !== peer) return;
    if (typeof s.id === 'number') { if (seen.has(s.id)) return; seen.add(s.id); if (s.id > lastId) lastId = s.id; }
    onSignal(s);
  };
  // Nome único por escuta: dois canais com o mesmo nome no supabase-js se atrapalham.
  const ch = db.channel(`ibm-sig-${peer.slice(-8)}-${++seq}-${Math.random().toString(36).slice(2, 6)}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'voice_signals', filter: `to_peer=eq.${peer}` }, (p) => deliver(p.new as Signal))
    .subscribe();
  let busy = false;
  const poll = async () => {
    if (busy || !alive || !active()) return;
    busy = true;
    try {
      const { data } = await db.from('voice_signals').select('*').eq('to_peer', peer).gt('id', lastId).order('id').limit(200);
      for (const s of (data ?? []) as Signal[]) deliver(s);
    } catch { /* tenta de novo na próxima */ } finally { busy = false; }
  };
  const t = setInterval(() => void poll(), POLL_MS);
  void poll();
  return () => { alive = false; clearInterval(t); void db.removeChannel(ch); };
}

let demoBc: Record<string, BroadcastChannel> = {};
/** Manda um recado. Erro do servidor vira exceção com uma mensagem legível. */
export async function sendSignal(s: Signal, demoChannel: string): Promise<void> {
  const db = cloudDb();
  if (db) {
    const { error } = await db.from('voice_signals').insert(s);
    if (error) throw new Error(/voice_signals/.test(error.message) ? 'A chamada/vídeo usa as tabelas do SQL 0010: rode o SQL 0010.' : error.message);
    return;
  }
  if (typeof BroadcastChannel === 'undefined') return;
  demoBc[demoChannel] ??= new BroadcastChannel(demoChannel);
  demoBc[demoChannel].postMessage(s);
}
export function _resetDemoSignals() { for (const b of Object.values(demoBc)) b.close(); demoBc = {}; }
