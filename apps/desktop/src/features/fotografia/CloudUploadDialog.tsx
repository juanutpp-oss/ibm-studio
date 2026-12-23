import { useMemo, useState } from 'react';
import { CheckCircle2, CloudUpload, ExternalLink, Loader2 } from 'lucide-react';
import { formatDateBR, sanitizeFolderName, suggestFolderName } from '@ibm/core';
import { loadTeraboxCreds, upcomingEvents, useStudio } from '@ibm/data';
import { Badge, Button, Card, Dialog, Field, Input, Select } from '@ibm/ui';
import { PhotoRenderer } from './glRenderer';
import { usePhotoSession } from './session';
import { demoProvider, localProvider, teraboxProvider, type CloudProvider, type UploadProgress, type UploadResult } from './upload';

/** Modal "Como deseja salvar a pasta?" com sugestão do culto/evento da aba Escala + envio com progresso. */
export function CloudUploadDialog({ onClose }: { onClose: () => void }) {
  const s = useStudio((x) => x);
  const ses = usePhotoSession();
  const events = upcomingEvents(s, '2026-01-01', true);
  // fotos costumam ser enviadas depois do culto: sugere o último evento até amanhã
  const recent = [...events].reverse().find((e) => e.date_time.slice(0, 10) <= new Date(Date.now() + 864e5).toISOString().slice(0, 10));
  const [eventId, setEventId] = useState(s.activeEventId ?? recent?.id ?? events[0]?.id ?? '');
  const event = s.events.find((e) => e.id === eventId);
  const [folder, setFolder] = useState(suggestFolderName(event));
  const providers: CloudProvider[] = useMemo(() => [teraboxProvider(s.settings.terabox.connected ? loadTeraboxCreds() : null), localProvider, demoProvider], [s.settings.terabox.connected]);
  const [providerId, setProviderId] = useState<CloudProvider['id']>(providers.find((p) => p.available)!.id);
  const provider = providers.find((p) => p.id === providerId)!;
  const [phase, setPhase] = useState<'form' | 'exporting' | 'uploading' | 'done' | 'error'>('form');
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [exported, setExported] = useState(0);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [error, setError] = useState('');

  const start = async () => {
    try {
      setPhase('exporting');
      const renderer = new PhotoRenderer();
      const files = [];
      for (const p of ses.photos) {
        renderer.setImage(p.bitmap);
        const blob = await renderer.export(p.adjustments);
        files.push({ name: p.name.replace(/\.\w+$/, '') + '.jpg', blob });
        setExported((n) => n + 1);
      }
      setPhase('uploading');
      const name = sanitizeFolderName(folder);
      const r = await provider.upload(name, files, setProgress);
      setResult(r);
      setPhase('done');
      s.notify('Fotos enviadas', `${r.count} fotos em "${r.folderName}" (${provider.label})`, eventId || undefined);
    } catch (e) {
      setError((e as Error).message);
      setPhase('error');
    }
  };

  const pct = progress ? Math.round((progress.bytesSent / Math.max(1, progress.bytesTotal)) * 100) : 0;

  return (
    <Dialog open onClose={phase === 'uploading' || phase === 'exporting' ? () => {} : onClose} title="Salvar na nuvem" className="max-w-xl"
      footer={phase === 'form' ? <>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="success" disabled={!folder.trim() || !provider.available} onClick={start}><CloudUpload size={15} /> Criar pasta e enviar {ses.photos.length} fotos</Button>
      </> : phase === 'done' || phase === 'error' ? <Button variant="primary" onClick={onClose}>Fechar</Button> : undefined}>
      {phase === 'form' && (
        <div className="space-y-4">
          <Field label="Culto / evento destas fotos">
            <Select value={eventId} onChange={(e) => { setEventId(e.target.value); setFolder(suggestFolderName(s.events.find((x) => x.id === e.target.value))); }}>
              {events.map((e) => <option key={e.id} value={e.id}>{e.title} — {formatDateBR(e.date_time, { year: true })}</option>)}
            </Select>
          </Field>
          <Field label="Nome da pasta para este culto/evento:" hint="Sugerido a partir da aba Escala. Você pode editar antes de confirmar.">
            <Input value={folder} onChange={(e) => setFolder(e.target.value)} autoFocus />
          </Field>
          <Field label="Destino">
            <div className="space-y-1.5">
              {providers.map((p) => (
                <label key={p.id} className={`flex items-center gap-2 rounded-lg border p-2.5 text-sm ${p.available ? 'border-line' : 'border-line opacity-50'}`}>
                  <input type="radio" disabled={!p.available} checked={providerId === p.id} onChange={() => setProviderId(p.id)} />
                  <span className="flex-1">{p.label}</span>
                  {!p.available && <Badge tone="warn">{p.reason}</Badge>}
                </label>
              ))}
            </div>
          </Field>
          {providerId === 'terabox' && <Card className="p-2.5 text-[11px] text-muted">A pasta será criada em <span className="text-fg">{loadTeraboxCreds()?.root}/{sanitizeFolderName(folder)}</span> no TeraBox da igreja.</Card>}
        </div>
      )}
      {(phase === 'exporting' || phase === 'uploading') && (
        <div className="space-y-3 py-2">
          <div className="flex items-center gap-2 text-sm font-medium"><Loader2 size={16} className="animate-spin" />
            {phase === 'exporting' ? `Revelando fotos em alta resolução (${exported}/${ses.photos.length})...` : `Enviando ${progress ? progress.fileIndex + 1 : 1}/${ses.photos.length}: ${progress?.fileName ?? ''}`}
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-surface-3">
            <div className="h-full bg-ok transition-all" style={{ width: `${phase === 'exporting' ? (exported / ses.photos.length) * 100 : pct}%` }} />
          </div>
          <div className="text-right text-xs text-muted tabular-nums">{phase === 'uploading' ? `${pct}%` : ''}</div>
        </div>
      )}
      {phase === 'done' && result && (
        <div className="flex flex-col items-center gap-2 py-4 text-center">
          <CheckCircle2 size={44} className="text-ok" />
          <div className="text-base font-semibold">{result.count} fotos salvas</div>
          <div className="text-sm text-muted">Pasta “{result.folderName}” · {provider.label}</div>
          {result.folderUrl && <a href={result.folderUrl} target="_blank" rel="noreferrer"><Button size="sm"><ExternalLink size={13} /> Abrir pasta</Button></a>}
        </div>
      )}
      {phase === 'error' && <p className="text-sm text-danger">Erro: {error}</p>}
    </Dialog>
  );
}
