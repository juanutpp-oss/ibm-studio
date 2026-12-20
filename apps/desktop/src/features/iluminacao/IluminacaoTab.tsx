import { shortcutOk } from '../../lib/shortcuts';
import { useEffect, useRef, useState } from 'react';
import { Lightbulb, Pause, Plus, Power, Save, Snowflake, Trash2, Zap } from 'lucide-react';
import {
  FIXTURE_LIBRARY, MH_POSITION_PRESETS, findPatchOverlaps, nextFreeAddress, previewColor, tapTempo, uid,
  type ChannelFunction, type DmxFixture, type DmxScene, type FixtureType, type ID,
} from '@ibm/core';
import { useStudio } from '@ibm/data';
import { Badge, Button, Card, Dialog, Field, Input, Kbd, SectionTitle, Segmented, Select, Slider, cn } from '@ibm/ui';
import {
  clearProgrammer, releaseScene, setBpm, setGroupMaster, setMaster, setProgrammer, snapshotValues, toggleBlackout, toggleFreeze,
  triggerScene, useDmx,
} from './runtime';
import { useLiturgyLive } from '../../components/LiveClock';

export function IluminacaoTab() {
  const [view, setView] = useState<'live' | 'patch'>('live');
  const dmx = useDmx();
  const scenes = useStudio((s) => s.scenes);
  const live = useLiturgyLive();

  // Atalhos: Shift+B = BLACKOUT (nunca só o Espaço — era fácil apagar a igreja sem querer), F1–F12 = cenas, Z = freeze
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.shiftKey && e.key.toLowerCase() === 'b' && !e.ctrlKey && !e.metaKey && !e.repeat && !(e.target as HTMLElement).closest('input,textarea,select')) { e.preventDefault(); toggleBlackout(); return; }
      if (!shortcutOk(e)) return;
      if (e.key.toLowerCase() === 'z') { toggleFreeze(); return; }
      const sc = scenes.find((x) => x.shortcut_key && x.shortcut_key.toLowerCase() === e.key.toLowerCase());
      if (sc) { e.preventDefault(); triggerScene(sc.id); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [scenes]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <Segmented value={view} onChange={setView} options={[{ value: 'live', label: 'Controle ao vivo' }, { value: 'patch', label: 'Patch DMX' }]} />
        {live.isLive && live.item?.notes_lighting && <Badge tone="warn"><Lightbulb size={11} /> {live.item.title}: {live.item.notes_lighting}</Badge>}
        <div className="ml-auto flex items-center gap-2">
          {dmx.stageDim < 0.99 && <Badge tone="accent">Palco reduzido ({Math.round((1 - dmx.stageDim) * 100)}%) pela Projeção</Badge>}
          <Button variant={dmx.frozen ? 'primary' : 'secondary'} onClick={toggleFreeze}><Snowflake size={15} /> FREEZE <Kbd>Z</Kbd></Button>
          <Button variant={dmx.blackout ? 'danger' : 'secondary'} className={cn(dmx.blackout && 'animate-pulse')} onClick={() => toggleBlackout()}><Power size={15} /> BLACKOUT <Kbd>Shift+B</Kbd></Button>
        </div>
      </div>
      {view === 'live' ? <LiveBoard /> : <PatchView />}
    </div>
  );
}

function LiveBoard() {
  const s = useStudio((x) => x);
  const dmx = useDmx();
  const [selected, setSelected] = useState<ID[]>([]);
  const [taps, setTaps] = useState<number[]>([]);
  const [recording, setRecording] = useState(false);
  const groups = [...new Set(s.fixtures.map((f) => f.group ?? "").filter(Boolean))];
  const movers = s.fixtures.filter((f) => f.type === 'moving_head');
  const sel = s.fixtures.filter((f) => selected.includes(f.id));
  const selHas = (fn: ChannelFunction) => sel.some((f) => f.channel_map.includes(fn));
  const progVal = (fn: ChannelFunction) => (sel[0] ? dmx.programmer[sel[0].id]?.[fn] ?? dmx.values[sel[0].id]?.[fn] ?? 0 : 0);

  const tap = () => {
    const t = [...taps, performance.now()].slice(-6);
    setTaps(t);
    const bpm = tapTempo(t);
    if (bpm) setBpm(bpm);
  };

  return (
    <div className="flex min-h-0 flex-1">
      <div className="min-w-0 flex-1 space-y-4 overflow-y-auto p-4">
        {/* Cenas */}
        <div>
          <SectionTitle right={<div className="flex gap-1.5"><Button size="sm" variant="ghost" onClick={() => releaseScene()}>Liberar tudo</Button><Button size="sm" onClick={() => setRecording(true)}><Save size={13} /> Gravar cena</Button></div>}>Cenas e Chases</SectionTitle>
          <div className="grid grid-cols-3 gap-2 xl:grid-cols-6">
            {s.scenes.map((sc) => (
              <button key={sc.id} onClick={() => triggerScene(sc.id)}
                className={cn('pressable relative flex h-24 flex-col justify-between overflow-hidden rounded-xl border p-3 text-left hover:-translate-y-0.5', dmx.activeSceneId === sc.id ? 'border-transparent' : 'border-line hover:border-white/30')}
                style={{ background: `linear-gradient(135deg, ${sc.color_tag}${dmx.activeSceneId === sc.id ? '99' : '55'}, ${sc.color_tag}15)`, boxShadow: dmx.activeSceneId === sc.id ? `0 0 0 2px ${sc.color_tag}, 0 12px 30px -10px ${sc.color_tag}` : undefined }}>
                <div className="flex items-start justify-between">
                  <span className="text-sm leading-tight font-semibold">{sc.name}</span>
                  {sc.shortcut_key && <Kbd>{sc.shortcut_key}</Kbd>}
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-muted">
                  {sc.category === 'chase' ? <><Zap size={10} /> Chase · {sc.steps?.length} passos</> : <>Fade {(sc.fade_in_ms / 1000).toFixed(1)} s</>}
                </div>
                {dmx.activeSceneId === sc.id && <span className="absolute right-2 bottom-2 h-2 w-2 animate-pulse rounded-full bg-white" />}
              </button>
            ))}
          </div>
        </div>

        {/* Palco */}
        <div>
          <SectionTitle right={<span className="text-[11px] text-muted">Clique para selecionar refletores (Ctrl = vários)</span>}>Visualização do palco</SectionTitle>
          <StageView selected={selected} onSelect={(id, add) => setSelected(add ? (selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]) : [id])} />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {groups.map((g) => <Button key={g} size="sm" variant="outline" onClick={() => setSelected(s.fixtures.filter((f) => f.group === g).map((f) => f.id))}>{g}</Button>)}
            <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Limpar seleção</Button>
            {Object.keys(dmx.programmer).length > 0 && <Button size="sm" variant="ghost" onClick={clearProgrammer}>Limpar programador</Button>}
          </div>
        </div>

        {/* Programador */}
        {sel.length > 0 && (
          <Card className="grid grid-cols-2 gap-4 p-4 xl:grid-cols-4">
            <div className="col-span-full text-xs font-semibold text-muted">Programador · {sel.map((f) => f.name).join(', ')}</div>
            {(['dimmer', 'red', 'green', 'blue', 'white', 'amber', 'uv', 'strobe'] as ChannelFunction[]).filter(selHas).map((fn) => (
              <Slider key={fn} label={FN_LABEL[fn] ?? fn} min={0} max={255} value={Math.round(progVal(fn))} onChange={(v) => setProgrammer(selected, fn, v)} />
            ))}
            {(selHas('red') && selHas('green')) && (
              <div className="col-span-full flex flex-wrap gap-1.5">
                {COLOR_SWATCHES.map((c) => (
                  <button key={c.name} title={c.name} className="h-7 w-7 rounded-full border border-white/20" style={{ background: c.css }}
                    onClick={() => { setProgrammer(selected, 'red', c.r); setProgrammer(selected, 'green', c.g); setProgrammer(selected, 'blue', c.b); if (selHas('dimmer') && progVal('dimmer') < 10) setProgrammer(selected, 'dimmer', 255); }} />
                ))}
              </div>
            )}
          </Card>
        )}

        {/* Moving heads */}
        {movers.length > 0 && (
          <div>
            <SectionTitle>Moving Heads · Pan / Tilt</SectionTitle>
            <div className="flex gap-4">
              <XYPad ids={movers.map((m) => m.id)} />
              <div className="flex flex-col gap-1.5">
                {MH_POSITION_PRESETS.map((p) => (
                  <Button key={p.name} size="sm" onClick={() => { const ids = movers.map((m) => m.id); setProgrammer(ids, 'pan', p.pan); setProgrammer(ids, 'tilt', p.tilt); setProgrammer(ids, 'dimmer', 255); }}>{p.name}</Button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Faders */}
      <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-l border-line p-4">
        <div>
          <SectionTitle>Masters</SectionTitle>
          <div className="flex h-56 justify-around">
            <VFader label="GERAL" value={dmx.master} onChange={setMaster} accent />
            {groups.map((g) => <VFader key={g} label={g} value={dmx.groupMasters[g] ?? 1} onChange={(v) => setGroupMaster(g, v)} />)}
          </div>
        </div>
        <Card className="space-y-2 p-3">
          <SectionTitle className="pb-0">Velocidade dos chases</SectionTitle>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-bold tabular-nums">{dmx.bpm}</span><span className="text-xs text-muted">BPM</span>
            <Button className="ml-auto" variant="primary" onClick={tap}><Pause size={13} className="rotate-90" /> TAP</Button>
          </div>
          <input type="range" min={30} max={240} value={dmx.bpm} onChange={(e) => setBpm(+e.target.value)} className="w-full" />
        </Card>
        <ChannelMonitor />
      </aside>
      {recording && <RecordSceneDialog onClose={() => setRecording(false)} />}
    </div>
  );
}

const FN_LABEL: Partial<Record<ChannelFunction, string>> = { dimmer: 'Dimmer', red: 'Vermelho', green: 'Verde', blue: 'Azul', white: 'Branco', amber: 'Âmbar', uv: 'UV', strobe: 'Strobo' };
const COLOR_SWATCHES = [
  { name: 'Vermelho', r: 255, g: 0, b: 0 }, { name: 'Âmbar', r: 255, g: 140, b: 0 }, { name: 'Amarelo', r: 255, g: 220, b: 0 },
  { name: 'Verde', r: 0, g: 255, b: 0 }, { name: 'Ciano', r: 0, g: 220, b: 255 }, { name: 'Azul', r: 0, g: 0, b: 255 },
  { name: 'Roxo', r: 140, g: 0, b: 255 }, { name: 'Magenta', r: 255, g: 0, b: 200 }, { name: 'Branco', r: 255, g: 255, b: 255 },
].map((c) => ({ ...c, css: `rgb(${c.r},${c.g},${c.b})` }));

function StageView({ selected, onSelect }: { selected: ID[]; onSelect: (id: ID, additive: boolean) => void }) {
  const fixtures = useStudio((s) => s.fixtures);
  const dmx = useDmx();
  const scale = dmx.blackout ? 0 : dmx.master * dmx.stageDim;
  return (
    <div className="relative h-72 overflow-hidden rounded-xl border border-line bg-[radial-gradient(ellipse_at_50%_100%,#141826,#07080c)]">
      <div className="absolute inset-x-[8%] bottom-[8%] h-[30%] rounded-t-[40%] border-t border-white/5 bg-white/[0.02]" />
      <span className="absolute right-3 bottom-1 text-[10px] tracking-widest text-muted/50">↓ PÚBLICO</span>
      {fixtures.map((f) => {
        const g = f.group ? dmx.groupMasters[f.group] ?? 1 : 1;
        const c = previewColor(f, dmx.values[f.id], scale * g);
        const glow = `rgba(${c.r},${c.g},${c.b},${Math.min(1, c.a * 1.2)})`;
        return (
          <button key={f.id} onClick={(e) => onSelect(f.id, e.ctrlKey || e.metaKey || e.shiftKey)} title={`${f.name} · U${f.universe} @${f.start_channel}`}
            className={cn('absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-colors', selected.includes(f.id) ? 'border-accent' : 'border-white/15', f.type === 'moving_head' ? 'h-9 w-9' : 'h-7 w-7')}
            style={{ left: `${(f.stage_x ?? 0.5) * 100}%`, top: `${(f.stage_y ?? 0.5) * 100}%`, background: `rgb(${c.r},${c.g},${c.b})`, boxShadow: c.a > 0.02 ? `0 0 ${20 + 40 * c.a}px ${8 * c.a}px ${glow}` : 'none' }}>
            <span className="absolute top-full left-1/2 mt-1 -translate-x-1/2 text-[9px] whitespace-nowrap text-muted">{f.name}</span>
          </button>
        );
      })}
    </div>
  );
}

function XYPad({ ids }: { ids: ID[] }) {
  const dmx = useDmx();
  const ref = useRef<HTMLDivElement>(null);
  const pan = dmx.programmer[ids[0]]?.pan ?? dmx.values[ids[0]]?.pan ?? 128;
  const tilt = dmx.programmer[ids[0]]?.tilt ?? dmx.values[ids[0]]?.tilt ?? 128;
  const move = (e: React.PointerEvent) => {
    if (e.buttons !== 1) return;
    const r = ref.current!.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    setProgrammer(ids, 'pan', Math.round(x * 255));
    setProgrammer(ids, 'tilt', Math.round(y * 255));
  };
  return (
    <div ref={ref} onPointerDown={move} onPointerMove={move} className="relative h-44 w-72 cursor-crosshair touch-none rounded-xl border border-line bg-[linear-gradient(var(--line)_1px,transparent_1px),linear-gradient(90deg,var(--line)_1px,transparent_1px)] bg-[length:24px_24px]">
      <div className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-accent shadow-lg" style={{ left: `${(pan / 255) * 100}%`, top: `${(tilt / 255) * 100}%` }} />
      <span className="absolute right-2 bottom-1 text-[10px] text-muted tabular-nums">Pan {Math.round(pan)} · Tilt {Math.round(tilt)}</span>
    </div>
  );
}

function VFader({ label, value, onChange, accent }: { label: string; value: number; onChange: (v: number) => void; accent?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <span className="text-[11px] tabular-nums">{Math.round(value * 100)}%</span>
      <input type="range" min={0} max={1} step={0.01} value={value} onChange={(e) => onChange(+e.target.value)}
        className={cn('h-40 w-6', accent && 'accent-amber-400')} style={{ writingMode: 'vertical-lr', direction: 'rtl' } as React.CSSProperties} />
      <span className="max-w-14 truncate text-[10px] font-semibold text-muted">{label}</span>
    </div>
  );
}

function ChannelMonitor() {
  const dmx = useDmx();
  const u0 = dmx.universes[0] ?? [];
  const used = Math.max(80, u0.findLastIndex((v) => v > 0) + 8);
  return (
    <div>
      <SectionTitle>Universo 1 · canais 1–{Math.min(512, used)}</SectionTitle>
      <div className="grid grid-cols-10 gap-px">
        {Array.from({ length: Math.min(512, used) }, (_, i) => (
          <div key={i} className="relative h-5 overflow-hidden rounded-[2px] bg-surface-3" title={`Canal ${i + 1}: ${u0[i] ?? 0}`}>
            <div className="absolute inset-x-0 bottom-0 bg-amber-400/80" style={{ height: `${((u0[i] ?? 0) / 255) * 100}%` }} />
            <span className="absolute inset-0 text-center text-[7px] leading-5 text-white/60">{i + 1}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function RecordSceneDialog({ onClose }: { onClose: () => void }) {
  const s = useStudio((x) => x);
  const [name, setName] = useState('');
  const [fade, setFade] = useState(2);
  const [key, setKey] = useState('');
  const [color, setColor] = useState('#8b5cf6');
  return (
    <Dialog open onClose={onClose} title="Gravar cena a partir do estado atual"
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!name.trim()} onClick={() => {
        const scene: DmxScene = { id: uid('scn'), name: name.trim(), category: 'scene', fade_in_ms: fade * 1000, channel_values: snapshotValues(), shortcut_key: key || undefined, color_tag: color };
        s.upsert('scenes', scene); clearProgrammer(); onClose();
      }}>Gravar</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nome" className="col-span-2"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Ceia — Âmbar suave" /></Field>
        <Field label="Fade de entrada (s)"><Input type="number" min={0} step={0.5} value={fade} onChange={(e) => setFade(+e.target.value)} /></Field>
        <Field label="Atalho (F7…F12 ou letra)"><Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="F7" /></Field>
        <Field label="Cor do botão"><Input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}

function PatchView() {
  const s = useStudio((x) => x);
  const [type, setType] = useState<FixtureType>('par_rgbw');
  const [name, setName] = useState('');
  const [universe, setUniverse] = useState(0);
  const overlaps = findPatchOverlaps(s.fixtures);
  const overlapIds = new Set(overlaps.flat());
  const footprint = FIXTURE_LIBRARY[type].channels.length;
  const nextAddr = nextFreeAddress(s.fixtures, universe, footprint);
  const usage = new Array(512).fill(null) as (DmxFixture | null)[];
  for (const f of s.fixtures.filter((x) => x.universe === universe)) for (let c = 0; c < f.channel_map.length; c++) usage[f.start_channel - 1 + c] = f;

  const add = () => {
    if (nextAddr < 0) return;
    s.upsert('fixtures', { id: uid('fx'), name: name || `${FIXTURE_LIBRARY[type].label.split(' (')[0]} ${s.fixtures.length + 1}`, type, universe, start_channel: nextAddr, channel_map: FIXTURE_LIBRARY[type].channels, group: 'Novo', stage_x: 0.5, stage_y: 0.5 });
    setName('');
  };

  return (
    <div className="flex min-h-0 flex-1 gap-4 overflow-hidden p-4">
      <div className="flex w-[520px] shrink-0 flex-col gap-3 overflow-y-auto">
        <Card className="grid grid-cols-2 gap-3 p-3">
          <Field label="Tipo de refletor" className="col-span-2">
            <Select value={type} onChange={(e) => setType(e.target.value as FixtureType)}>
              {Object.entries(FIXTURE_LIBRARY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          </Field>
          <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Lateral esquerda" /></Field>
          <Field label="Universo"><Input type="number" min={0} value={universe} onChange={(e) => setUniverse(+e.target.value)} /></Field>
          <Button variant="primary" className="col-span-2 justify-center" onClick={add} disabled={nextAddr < 0}><Plus size={14} /> Adicionar no endereço {nextAddr > 0 ? nextAddr : '—'} ({footprint} canais)</Button>
        </Card>
        {overlaps.length > 0 && <Card className="border-danger/40 bg-danger/10 p-2 text-xs text-danger">Endereços sobrepostos em {overlaps.length} par(es) de refletores.</Card>}
        <table className="w-full text-xs">
          <thead className="text-muted"><tr><th className="p-1.5 text-left">Nome</th><th className="text-left">Tipo</th><th>Grupo</th><th>U</th><th>Endereço</th><th /></tr></thead>
          <tbody>
            {s.fixtures.map((f) => (
              <tr key={f.id} className={cn('border-t border-line', overlapIds.has(f.id) && 'bg-danger/10')}>
                <td className="p-1"><Input className="h-7 text-xs" value={f.name} onChange={(e) => s.upsert('fixtures', { ...f, name: e.target.value })} /></td>
                <td className="text-muted">{FIXTURE_LIBRARY[f.type].label}</td>
                <td><Input className="h-7 w-20 text-xs" value={f.group ?? ''} onChange={(e) => s.upsert('fixtures', { ...f, group: e.target.value })} /></td>
                <td className="text-center">{f.universe + 1}</td>
                <td><Input className="h-7 w-16 text-xs" type="number" min={1} max={512} value={f.start_channel} onChange={(e) => s.upsert('fixtures', { ...f, start_channel: Math.max(1, Math.min(512, +e.target.value)) })} /></td>
                <td><button className="p-1 text-muted hover:text-danger" onClick={() => s.remove('fixtures', f.id)}><Trash2 size={13} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="min-w-0 flex-1 overflow-y-auto">
        <SectionTitle>Mapa de endereços — Universo {universe + 1} (1 a 512)</SectionTitle>
        <div className="grid grid-cols-[repeat(32,minmax(0,1fr))] gap-px">
          {usage.map((f, i) => {
            let h = 0;
            if (f) for (const ch of f.id) h = (h * 31 + ch.charCodeAt(0)) % 360;
            return (
              <div key={i} title={f ? `${i + 1}: ${f.name} · ${f.channel_map[i - f.start_channel + 1]}` : `${i + 1}: livre`}
                className="flex h-6 items-center justify-center rounded-[2px] text-[8px]" style={{ background: f ? `hsl(${h} 50% 35%)` : 'var(--surface-2)', color: f ? '#fff' : 'var(--muted)' }}>
                {i + 1}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
