// Biblioteca de fundos (imagens e vídeos) guardada NESTE computador (IndexedDB): continua lá depois de
// fechar o app. Temas e o telão apontam para ela com "media:<tipo>:<id>" (resolvido para um blob: na hora).
import { useEffect, useState } from 'react';

export interface MediaItem {
  id: string;
  name: string;
  kind: 'image' | 'video';
  mime: string;
  blob: Blob;
  /** De onde veio (ex.: "holyrics"). */
  source?: string;
  /** "fundo" (loops/imagens de fundo) ou "midia" (vídeos, fotos e slides para mostrar). */
  group?: 'fundo' | 'midia';
  size?: number;
  /** Miniatura em baixa resolução: avisa na tela. */
  lowRes?: boolean;
  createdAt: number;
}

const DB = 'ibm-media-library', STORE = 'media';
let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  return (dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbp = null; rej(r.error); };
  }));
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export const listMedia = () => tx<MediaItem[]>('readonly', (s) => s.getAll() as IDBRequest<MediaItem[]>).then((l) => l.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true })));
export const getMedia = (id: string) => tx<MediaItem | undefined>('readonly', (s) => s.get(id) as IDBRequest<MediaItem | undefined>);
export async function saveMedia(m: MediaItem) { await tx('readwrite', (s) => s.put(m)); changed(); }
export async function deleteMedia(id: string) { await tx('readwrite', (s) => s.delete(id)); urls.delete(id); changed(); }
export async function hasMedia(id: string) { return (await tx<IDBValidKey | undefined>('readonly', (s) => s.getKey(id))) !== undefined; }

/** Referência guardada no tema/fundo: "media:video:hly_VIDEO04". */
export const mediaRef = (m: Pick<MediaItem, 'id' | 'kind'>) => `media:${m.kind}:${m.id}`;
export function parseMediaRef(ref?: string | null): { kind: 'image' | 'video'; id: string } | null {
  const m = /^media:(image|video):(.+)$/.exec(ref ?? '');
  return m ? { kind: m[1] as 'image' | 'video', id: m[2] } : null;
}

const urls = new Map<string, Promise<string | null>>();
/** URL tocável (blob:) de um item da biblioteca. */
export function mediaUrl(id: string): Promise<string | null> {
  let p = urls.get(id);
  if (!p) {
    p = getMedia(id).then((m) => (m ? URL.createObjectURL(m.blob) : null)).catch(() => null);
    urls.set(id, p);
  }
  return p;
}

/** Resolve "media:..." para blob:; outras URLs passam direto. */
export function useResolvedMedia(ref?: string | null): string | undefined {
  const parsed = parseMediaRef(ref);
  const [url, setUrl] = useState<string | undefined>(parsed ? undefined : ref ?? undefined);
  useEffect(() => {
    const p = parseMediaRef(ref);
    if (!p) { setUrl(ref ?? undefined); return; }
    let alive = true;
    void mediaUrl(p.id).then((u) => { if (alive) setUrl(u ?? undefined); });
    return () => { alive = false; };
  }, [ref]);
  return url;
}

/** Lista da biblioteca que se atualiza quando algo é importado/apagado. */
export function useMediaLibrary(group?: 'fundo' | 'midia'): MediaItem[] {
  const [items, setItems] = useState<MediaItem[]>([]);
  useEffect(() => {
    const load = () => { void listMedia().then((l) => setItems(group ? l.filter((m) => (m.group ?? 'fundo') === group) : l)).catch(() => setItems([])); };
    load();
    listeners.add(load);
    return () => { listeners.delete(load); };
  }, [group]);
  return items;
}
