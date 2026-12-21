import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, History, ListOrdered, Pause, Play, RotateCcw, Trash2, X } from 'lucide-react';
import { syncLegacyFields, type Song } from '@ibm/core';
import { useStudio } from '@ibm/data';
import { Button, Dialog, SectionTitle, cn, useContextMenu } from '@ibm/ui';

// ---------------------------------------------------------------------------
// Preferências da apresentação (por computador)
// ---------------------------------------------------------------------------
export interface PresenterPrefs { titleSlide: boolean; autoSec: number; autoRepeat: boolean }
const PREF_KEY = 'ibm.presenter';
export function usePresenterPrefs(): [PresenterPrefs, (p: Partial<PresenterPrefs>) => void] {
  const [p, setP] = useState<PresenterPrefs>(() => ({ titleSlide: true, autoSec: 7, autoRepeat: true, ...JSON.parse(localStorage.getItem(PREF_KEY) || '{}') }));
  return [p, (x) => setP((cur) => { const n = { ...cur, ...x }; localStorage.setItem(PREF_KEY, JSON.stringify(n)); return n; })];
}

// ---------------------------------------------------------------------------
// Apresentação automática: avança sozinho a cada N segundos (avisos, leitura bíblica, letras)
// ---------------------------------------------------------------------------
export function AutoAdvance({ running, setRunning, prefs, setPrefs }: {
  running: boolean; setRunning: (v: boolean) => void; prefs: PresenterPrefs; setPrefs: (p: Partial<PresenterPrefs>) => void;
}) {
  return (
    <div className="flex items-center gap-1.5 rounded-lg border border-line px-1.5 py-0.5 text-[11px] text-muted" title="Apresentação automática">
      <button onClick={() => setRunning(!running)} className={cn('flex items-center gap-1 rounded px-1.5 py-0.5', running ? 'bg-accent text-accent-fg' : 'hover:text-fg')} aria-pressed={running}>
        {running ? <Pause size={11} /> : <Play size={11} />} Auto
      </button>
      <input type="number" min={2} max={120} value={prefs.autoSec} onChange={(e) => setPrefs({ autoSec: Math.max(2, Math.min(120, +e.target.value || 7)) })}
        className="w-10 rounded border border-line bg-bg px-1 text-center" aria-label="Segundos por slide" />s
      <label className="flex items-center gap-1"><input type="checkbox" checked={prefs.autoRepeat} onChange={(e) => setPrefs({ autoRepeat: e.target.checked })} /> repetir</label>
    </div>
  );
}

/** Dispara `next()` a cada `sec` segundos enquanto `running`. */
export function useAutoAdvance(running: boolean, sec: number, next: () => void, dep: unknown) {
  useEffect(() => {
    if (!running) return;
    const t = setInterval(next, sec * 1000);
    return () => clearInterval(t);
  }, [running, sec, dep]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---------------------------------------------------------------------------
// Configurar a ordem dos slides (repetir refrão, tirar uma parte) — salva na música
// ---------------------------------------------------------------------------
export function ArrangementDialog({ song, onClose }: { song: Song; onClose: () => void }) {
  const upsert = useStudio((s) => s.upsert);
  const parts = song.lyrics_slides;
  const [order, setOrder] = useState<number[]>(() => (song.arrangement?.length ? song.arrangement.filter((i) => i < parts.length) : parts.map((_, i) => i)));
  const move = (pos: number, d: number) => setOrder((o) => { const n = [...o]; const j = pos + d; if (j < 0 || j >= n.length) return o; [n[pos], n[j]] = [n[j], n[pos]]; return n; });
  const isDefault = order.length === parts.length && order.every((v, i) => v === i);
  const save = () => { upsert('songs', syncLegacyFields({ ...song, arrangement: isDefault ? null : order })); onClose(); };
  return (
    <Dialog open onClose={onClose} title={`Ordem dos slides · ${song.title}`} className="max-w-3xl"
      footer={<><Button variant="ghost" onClick={() => setOrder(parts.map((_, i) => i))}><RotateCcw size={13} /> Ordem original</Button><Button variant="primary" onClick={save}>Salvar ordem</Button></>}>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <SectionTitle>Partes da letra — clique para adicionar</SectionTitle>
          <div className="space-y-1.5">
            {parts.map((p, i) => (
              <button key={i} onClick={() => setOrder((o) => [...o, i])} className="w-full rounded-lg border border-line p-2 text-left text-xs hover:border-accent">
                <b>{p.label}</b><div className="line-clamp-2 text-muted whitespace-pre-line">{p.text}</div>
              </button>
            ))}
          </div>
        </div>
        <div>
          <SectionTitle>Ordem na apresentação ({order.length})</SectionTitle>
          <div className="space-y-1">
            {order.map((idx, pos) => (
              <div key={`${pos}-${idx}`} className="flex items-center gap-1.5 rounded-lg bg-surface-2 px-2 py-1.5 text-xs">
                <span className="w-5 text-muted">{pos + 1}.</span>
                <span className="flex-1 truncate"><b>{parts[idx]?.label}</b> · <span className="text-muted">{parts[idx]?.text.split('\n')[0]}</span></span>
                <button aria-label="Subir" onClick={() => move(pos, -1)} className="text-muted hover:text-fg"><ArrowUp size={13} /></button>
                <button aria-label="Descer" onClick={() => move(pos, 1)} className="text-muted hover:text-fg"><ArrowDown size={13} /></button>
                <button aria-label="Tirar" onClick={() => setOrder((o) => o.filter((_, k) => k !== pos))} className="text-muted hover:text-danger"><X size={13} /></button>
              </div>
            ))}
            {!order.length && <p className="text-xs text-muted">Vazio — adicione partes à esquerda.</p>}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

export const ArrangeButton = ({ onClick }: { onClick: () => void }) => (
  <Button size="sm" variant="ghost" onClick={onClick} title="Configurar a ordem dos slides"><ListOrdered size={13} /> Ordem</Button>
);

// ---------------------------------------------------------------------------
// Histórico do que foi projetado nesta sessão
// ---------------------------------------------------------------------------
export interface HistoryEntry { key: string; title: string; at: number }
export function HistoryList({ entries, onOpen, onChange }: { entries: HistoryEntry[]; onOpen: (key: string) => void; onChange?: (next: HistoryEntry[]) => void }) {
  const menu = useContextMenu();
  if (!entries.length) return null;
  const drop = (h: HistoryEntry) => onChange?.(entries.filter((x) => !(x.key === h.key && x.at === h.at)));
  const clear = () => { if (confirm('Apagar todo o histórico de hoje?')) onChange?.([]); };
  return (
    <div className="mt-3">
      <SectionTitle right={onChange && <button className="text-[11px] text-muted hover:text-danger" onClick={clear} title="Apagar todo o histórico">Limpar</button>}><span className="flex items-center gap-1"><History size={12} /> Histórico de hoje</span></SectionTitle>
      {entries.slice().reverse().map((h) => (
        <button key={h.key + h.at} onClick={() => onOpen(h.key)}
          onContextMenu={(e) => menu.open(e, [
            { label: 'Abrir', icon: <History size={14} />, onClick: () => onOpen(h.key) },
            ...(onChange ? [
              { label: 'Excluir do histórico', icon: <Trash2 size={14} />, danger: true, onClick: () => drop(h) },
              { label: 'Limpar todo o histórico', icon: <Trash2 size={14} />, danger: true, onClick: clear },
            ] : []),
          ])}
          className="group flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-surface-2">
          <span className="text-[10px] text-muted tabular-nums">{new Date(h.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
          <span className="flex-1 truncate">{h.title}</span>
          {onChange && <span role="button" tabIndex={-1} title="Excluir do histórico" onClick={(e) => { e.stopPropagation(); drop(h); }} className="hidden rounded p-0.5 text-muted group-hover:inline-flex hover:text-danger"><X size={12} /></span>}
        </button>
      ))}
      {menu.node}
    </div>
  );
}
