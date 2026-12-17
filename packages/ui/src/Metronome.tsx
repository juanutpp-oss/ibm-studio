import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { beatsPerBar } from '@ibm/core';
import { Button } from './primitives';
import { cn } from './cn';

/** Metrônomo com agendamento via Web Audio (precisão de sample, não depende de setInterval). */
export function Metronome({ bpm: initialBpm, timeSignature = '4/4' }: { bpm: number; timeSignature?: string }) {
  const [bpm, setBpm] = useState(initialBpm);
  const [running, setRunning] = useState(false);
  const [beat, setBeat] = useState(-1);
  const ctxRef = useRef<AudioContext | null>(null);
  const timer = useRef<number | null>(null);
  const beats = beatsPerBar(timeSignature);

  useEffect(() => setBpm(initialBpm), [initialBpm]);

  useEffect(() => {
    if (!running) return;
    const ctx = ctxRef.current ?? new AudioContext();
    ctxRef.current = ctx;
    let next = ctx.currentTime + 0.05;
    let n = 0;
    const schedule = () => {
      while (next < ctx.currentTime + 0.12) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const accent = n % beats === 0;
        osc.frequency.value = accent ? 1600 : 1000;
        gain.gain.setValueAtTime(0.0001, next);
        gain.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.3, next + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.0001, next + 0.05);
        osc.connect(gain).connect(ctx.destination);
        osc.start(next);
        osc.stop(next + 0.06);
        const b = n % beats;
        const delay = Math.max(0, (next - ctx.currentTime) * 1000);
        window.setTimeout(() => setBeat(b), delay);
        next += 60 / bpm;
        n++;
      }
    };
    schedule();
    timer.current = window.setInterval(schedule, 25);
    return () => { if (timer.current) window.clearInterval(timer.current); setBeat(-1); };
  }, [running, bpm, beats]);

  return (
    <div className="flex items-center gap-3">
      <Button size="icon" variant={running ? 'primary' : 'secondary'} onClick={() => setRunning((r) => !r)} aria-label="Metrônomo">
        {running ? <Pause size={16} /> : <Play size={16} />}
      </Button>
      <div className="flex gap-1">
        {Array.from({ length: beats }, (_, i) => (
          <span key={i} className={cn('h-3 w-3 rounded-full bg-surface-3 transition', beat === i && (i === 0 ? 'bg-accent' : 'bg-fg'))} />
        ))}
      </div>
      <input type="number" min={30} max={260} value={bpm} onChange={(e) => setBpm(Math.max(30, Math.min(260, +e.target.value || 60)))} className="h-8 w-16 rounded-md border border-line bg-bg px-2 text-sm tabular-nums" />
      <span className="text-xs text-muted">BPM · {timeSignature}</span>
    </div>
  );
}
