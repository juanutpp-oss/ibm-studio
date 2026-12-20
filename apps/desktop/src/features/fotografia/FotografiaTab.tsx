import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check, CheckCheck, ClipboardCopy, ClipboardPaste, CloudUpload, FolderOpen, ImagePlus, Layers, RotateCcw, Save, SplitSquareHorizontal,
  Sparkles, Stamp, Trash2, Upload,
} from 'lucide-react';
import { ADJUSTMENT_SPECS, DEFAULT_ADJUSTMENTS, canSaveToCloud, copyableAdjustments, isAdjusted, uid, withDefaults, type PhotoAdjustments } from '@ibm/core';
import { currentUser, useStudio } from '@ibm/data';
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, SectionTitle, Select, Slider, cn } from '@ibm/ui';
import { PhotoRenderer } from './glRenderer';
import { generateSamplePhotos, usePhotoSession } from './session';
import { CloudUploadDialog } from './CloudUploadDialog';

export function FotografiaTab() {
  const ses = usePhotoSession();
  const [cloudOpen, setCloudOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const current = ses.photos.find((p) => p.id === ses.currentId);
  const finalizedCount = ses.photos.filter((p) => p.finalized).length;
  const ready = canSaveToCloud(ses.photos);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false);
    void ses.add(Array.from(e.dataTransfer.files));
  };

  return (
    <div className="flex h-full flex-col" onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={onDrop}>
      {/* Barra do fluxo */}
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <Step n={1} label="Importar" done={ses.photos.length > 0} active={ses.photos.length === 0} />
        <div className="h-px w-6 bg-line" />
        <Step n={2} label="Editar e salvar cada foto" done={ready} active={ses.photos.length > 0 && !ready} />
        <div className="h-px w-6 bg-line" />
        <Step n={3} label="Salvar na nuvem" done={false} active={ready} />
        <div className="ml-auto flex items-center gap-2">
          <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp,.cr2,.cr3,.nef,.arw,.dng" className="hidden" onChange={(e) => e.target.files && void ses.add(Array.from(e.target.files))} />
          <input ref={dirRef} type="file" multiple className="hidden" {...({ webkitdirectory: '' } as object)} onChange={(e) => e.target.files && void ses.add(Array.from(e.target.files).filter((f) => /\.(jpe?g|png|webp)$/i.test(f.name)))} />
          <Button size="sm" onClick={() => fileRef.current?.click()}><ImagePlus size={14} /> Adicionar fotos</Button>
          <Button size="sm" onClick={() => dirRef.current?.click()}><FolderOpen size={14} /> Pasta / cartão SD</Button>
          {ses.photos.length > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-line px-3 py-1">
              <div className="h-1.5 w-28 overflow-hidden rounded-full bg-surface-3"><div className="h-full bg-ok transition-all" style={{ width: `${(finalizedCount / ses.photos.length) * 100}%` }} /></div>
              <span className="text-xs tabular-nums text-muted">{finalizedCount}/{ses.photos.length} salvas</span>
            </div>
          )}
          {ready && (
            <Button variant="success" className="animate-[pulse_2s_ease-in-out_3] shadow-lg shadow-ok/20" onClick={() => setCloudOpen(true)}><CloudUpload size={16} /> SALVAR NA NUVEM</Button>
          )}
        </div>
      </div>

      {ses.rejected.length > 0 && (
        <div className="border-b border-warn/30 bg-warn/10 px-4 py-1.5 text-xs text-warn">Ignoradas: {ses.rejected.join(' · ')}</div>
      )}

      {ses.photos.length === 0 ? (
        <div className={cn('m-6 flex flex-1 items-center justify-center rounded-2xl border-2 border-dashed', dragOver ? 'border-accent bg-accent/5' : 'border-line')}>
          <EmptyState icon={<Upload size={40} />} title="Arraste as fotos do culto aqui"
            action={<div className="flex gap-2">
              <Button variant="primary" onClick={() => fileRef.current?.click()}><ImagePlus size={15} /> Selecionar fotos</Button>
              <Button onClick={async () => { const { blobs, names } = await generateSamplePhotos(4); await ses.add(blobs, names); }}><Sparkles size={15} /> Usar fotos de exemplo</Button>
            </div>}>
            JPEG, PNG ou WebP do cartão SD ou de uma pasta. As edições são não-destrutivas: o arquivo original nunca é alterado.
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="flex min-h-0 flex-1">
            <div className="min-w-0 flex-1">{current && <Viewer key={current.id} />}</div>
            {current && <AdjustPanel />}
          </div>
          <Filmstrip />
        </>
      )}
      {cloudOpen && <CloudUploadDialog onClose={() => setCloudOpen(false)} />}
    </div>
  );
}

function Step({ n, label, done, active }: { n: number; label: string; done: boolean; active: boolean }) {
  return (
    <div className={cn('flex items-center gap-2 rounded-full py-1 pr-3 pl-1 text-xs font-semibold transition-colors', active ? 'text-fg' : done ? 'text-ok' : 'text-muted')}
      style={active ? { background: 'color-mix(in oklab, var(--tab) 16%, transparent)' } : undefined}>
      <span className={cn('flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold transition-colors', done ? 'bg-ok-solid text-white' : active ? 'text-white' : 'bg-surface-3')} style={active && !done ? { background: 'var(--tab)' } : undefined}>{done ? <Check size={12} className="anim-pop" /> : n}</span>
      {label}
    </div>
  );
}

function Viewer() {
  const ses = usePhotoSession();
  const photo = ses.photos.find((p) => p.id === ses.currentId)!;
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<PhotoRenderer | null>(null);
  const [split, setSplit] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [box, setBox] = useState({ w: 800, h: 600 });

  useEffect(() => {
    const el = boxRef.current!;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    try {
      rendererRef.current = new PhotoRenderer(canvasRef.current!);
      rendererRef.current.setImage(photo.bitmap);
    } catch (e) { setError((e as Error).message); }
  }, [photo.bitmap]);

  const out = rendererRef.current?.outputSize(photo.adjustments) ?? { w: photo.width, h: photo.height };
  const k = Math.min((box.w - 48) / out.w, (box.h - 48) / out.h, 1.5);
  const dw = Math.max(1, Math.round(out.w * k)), dh = Math.max(1, Math.round(out.h * k));

  useEffect(() => {
    const r = rendererRef.current;
    if (!r) return;
    const id = requestAnimationFrame(() => r.render(photo.adjustments, Math.round(dw * devicePixelRatio), Math.round(dh * devicePixelRatio), split ?? -1));
    return () => cancelAnimationFrame(id);
  }, [photo.adjustments, dw, dh, split]);

  return (
    <div ref={boxRef} className="relative flex h-full items-center justify-center bg-[#08090c]">
      {error ? <p className="text-sm text-danger">{error}</p> : (
        <div className="relative" style={{ width: dw, height: dh }}>
          <canvas ref={canvasRef} style={{ width: dw, height: dh }} className="shadow-2xl" />
          {photo.adjustments.watermark && <div className="pointer-events-none absolute right-3 bottom-2 text-[11px] font-semibold text-white/80 drop-shadow">IBM Studio · Igreja Batista Memorial · Nova Friburgo</div>}
          {split !== null && (
            <>
              <div className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white/80" style={{ left: `${split * 100}%` }} />
              <span className="absolute top-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">ANTES</span>
              <span className="absolute top-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">DEPOIS</span>
              <input type="range" min={0} max={1} step={0.001} value={split} onChange={(e) => setSplit(+e.target.value)} className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0" />
            </>
          )}
        </div>
      )}
      <div className="absolute top-3 left-3 flex items-center gap-2">
        <Button size="sm" variant={split !== null ? 'primary' : 'secondary'} onClick={() => setSplit(split === null ? 0.5 : null)}><SplitSquareHorizontal size={14} /> Antes / Depois</Button>
        <Badge>{photo.name} · {photo.width}×{photo.height}</Badge>
        {photo.finalized && <Badge tone="ok"><Check size={11} /> Salva</Badge>}
      </div>
    </div>
  );
}

function AdjustPanel() {
  const ses = usePhotoSession();
  const s = useStudio((x) => x);
  const user = currentUser(s);
  const photo = ses.photos.find((p) => p.id === ses.currentId)!;
  const a = photo.adjustments;
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetName, setPresetName] = useState('');
  const set = (patch: Partial<PhotoAdjustments>) => ses.update(photo.id, patch);
  const groups = useMemo(() => [...new Set(ADJUSTMENT_SPECS.map((x) => x.group))], []);
  const targets = ses.selected.length > 1 ? ses.selected : [photo.id];
  const nextUnfinalized = () => ses.photos.find((p) => !p.finalized && p.id !== photo.id);

  const finalize = () => {
    ses.setFinalized(photo.id, true);
    const n = nextUnfinalized();
    if (n) ses.setCurrent(n.id);
  };

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-line">
      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        <div>
          <SectionTitle right={<Button size="sm" variant="ghost" onClick={() => setSavingPreset(true)}><Layers size={13} /> Salvar preset</Button>}>Presets da igreja</SectionTitle>
          <div className="flex flex-wrap gap-1.5">
            {s.presets.map((p) => (
              <button key={p.id} className="rounded-full border border-line px-2.5 py-1 text-[11px] hover:border-accent hover:text-fg" onClick={() => ses.applyTo(targets, { ...copyableAdjustments(DEFAULT_ADJUSTMENTS), ...p.adjustments })} title={targets.length > 1 ? `Aplicar em ${targets.length} fotos` : 'Aplicar'}>
                {p.name}
              </button>
            ))}
          </div>
        </div>
        {groups.map((g) => (
          <div key={g} className="space-y-2.5">
            <SectionTitle className="pb-0">{g}</SectionTitle>
            {ADJUSTMENT_SPECS.filter((x) => x.group === g).map((spec) => (
              <Slider key={spec.key} label={spec.label} min={spec.min} max={spec.max} step={spec.step} value={a[spec.key] as number}
                format={(v) => (spec.key === 'exposure' ? `${v > 0 ? '+' : ''}${v.toFixed(2)} EV` : spec.key === 'crop_zoom' ? `${v.toFixed(2)}×` : spec.key === 'rotation' ? `${v.toFixed(1)}°` : String(Math.round(v)))}
                onChange={(v) => set({ [spec.key]: v } as Partial<PhotoAdjustments>)} onReset={() => set({ [spec.key]: DEFAULT_ADJUSTMENTS[spec.key] } as Partial<PhotoAdjustments>)} />
            ))}
            {g === 'Geometria' && (
              <Field label="Proporção do recorte">
                <Select value={a.crop_aspect} onChange={(e) => set({ crop_aspect: e.target.value as PhotoAdjustments['crop_aspect'] })}>
                  <option value="original">Original</option><option value="16:9">16:9 (telão / YouTube)</option><option value="4:5">4:5 (Instagram)</option><option value="1:1">1:1</option><option value="3:2">3:2</option>
                </Select>
              </Field>
            )}
          </div>
        ))}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={a.watermark} onChange={(e) => set({ watermark: e.target.checked })} /><Stamp size={14} className="text-muted" /> Marca d'água da IBM</label>
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="sm" onClick={() => ses.copy(copyableAdjustments(a))}><ClipboardCopy size={13} /> Copiar ajustes</Button>
          <Button size="sm" disabled={!ses.clipboard} onClick={() => ses.clipboard && ses.applyTo(targets, ses.clipboard)}><ClipboardPaste size={13} /> Colar{targets.length > 1 ? ` (${targets.length})` : ''}</Button>
          <Button size="sm" variant="ghost" onClick={() => set({ ...DEFAULT_ADJUSTMENTS })}><RotateCcw size={13} /> Redefinir</Button>
          <Button size="sm" variant="ghost" onClick={() => ses.remove(photo.id)}><Trash2 size={13} /> Remover</Button>
        </div>
      </div>
      <div className="space-y-1.5 border-t border-line p-3">
        <Button variant={photo.finalized ? 'secondary' : 'primary'} className="w-full justify-center" onClick={photo.finalized ? () => ses.setFinalized(photo.id, false) : finalize}>
          {photo.finalized ? <><Check size={15} /> Foto salva — reabrir edição</> : <><Save size={15} /> Salvar foto finalizada</>}
        </Button>
        {targets.length > 1 && (
          <Button size="sm" className="w-full justify-center" onClick={() => targets.forEach((id) => ses.setFinalized(id, true))}><CheckCheck size={14} /> Salvar as {targets.length} selecionadas</Button>
        )}
        <p className="text-center text-[11px] text-muted">{isAdjusted(a) ? 'Ajustes aplicados (não-destrutivo)' : 'Sem ajustes'} · Ctrl/Shift+clique seleciona várias</p>
      </div>
      <Dialog open={savingPreset} onClose={() => setSavingPreset(false)} title="Salvar preset da igreja"
        footer={<><Button onClick={() => setSavingPreset(false)}>Cancelar</Button><Button variant="primary" disabled={!presetName.trim()} onClick={() => {
          s.upsert('presets', { id: uid('pp'), name: presetName.trim(), adjustments: copyableAdjustments(withDefaults(a)), created_by: user.id, created_at: new Date().toISOString() });
          setSavingPreset(false); setPresetName('');
        }}>Salvar</Button></>}>
        <Field label="Nome do preset"><Input autoFocus value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder='Ex: "Culto Noite - Luz Quente"' /></Field>
      </Dialog>
    </aside>
  );
}

function Filmstrip() {
  const ses = usePhotoSession();
  return (
    <div className="flex h-28 shrink-0 items-center gap-2 overflow-x-auto border-t border-line bg-surface/60 px-3">
      <Button size="sm" variant="ghost" onClick={ses.selectAll} className="shrink-0">Selecionar todas</Button>
      {ses.photos.map((p) => (
        <button key={p.id} onClick={(e) => ses.toggleSelect(p.id, e.ctrlKey || e.metaKey || e.shiftKey)}
          className={cn('relative h-20 shrink-0 overflow-hidden rounded-md border-2 transition', p.id === ses.currentId ? 'border-accent' : ses.selected.includes(p.id) ? 'border-accent/50' : 'border-transparent opacity-80 hover:opacity-100')}>
          <img src={p.thumb} className="h-full w-auto" alt={p.name} />
          {p.finalized && <span className="absolute top-1 right-1 rounded-full bg-ok p-0.5 text-white"><Check size={10} /></span>}
          {isAdjusted(p.adjustments) && !p.finalized && <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-warn" title="Editada, não salva" />}
        </button>
      ))}
    </div>
  );
}
