import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, ExternalLink, File, FileText, Folder, FolderOpen, Image as ImageIcon, Loader2, MonitorPlay, Music, Pencil, RefreshCw, Search } from 'lucide-react';
import {
  DRIVE_FOLDER, downloadDriveFile, driveFolderId, driveOpenUrl, drivePreviewUrl, listDriveFolder, loadAppConfig, setAppConfig, useAppConfig, type DriveFile,
} from '@ibm/data';
import { Button, Input } from './primitives';
import { openExternal } from './external';
import { useAccess } from './access';
import { cn } from './cn';

const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function iconOf(f: DriveFile) {
  if (f.mimeType === DRIVE_FOLDER) return <Folder size={16} className="text-amber-400" />;
  if (f.mimeType === 'application/pdf') return <FileText size={16} className="text-red-400" />;
  if (f.mimeType.startsWith('image/')) return <ImageIcon size={16} className="text-emerald-400" />;
  if (f.mimeType.startsWith('audio/')) return <Music size={16} className="text-fuchsia-400" />;
  if (/document|word|text/.test(f.mimeType)) return <FileText size={16} className="text-sky-400" />;
  return <File size={16} className="text-muted" />;
}
const canProject = (f: DriveFile) => f.mimeType === 'application/pdf' || f.mimeType === 'application/vnd.google-apps.document' || f.mimeType === 'application/vnd.google-apps.presentation';

/** Formulário do link da pasta (Pastor/Admin; no modo demonstração, qualquer um). */
function FolderForm({ onDone }: { onDone: () => void }) {
  const current = useAppConfig((c) => c.values.drive_folder_url) ?? '';
  const [draft, setDraft] = useState(current);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    try { await setAppConfig('drive_folder_url', draft.trim()); localStorage.setItem('ibm.cifras.drive', draft.trim()); onDone(); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="space-y-2 rounded-xl border border-line p-4 text-sm">
      <div className="flex items-center gap-2 font-semibold"><FolderOpen size={16} /> Drive de Cifras</div>
      <p className="text-xs text-muted">Cole o link da pasta compartilhada do Google Drive (a pasta precisa estar como “qualquer pessoa com o link”). Vale para todos os aparelhos.</p>
      <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="https://drive.google.com/drive/folders/..." aria-label="Link da pasta do Drive" />
      {draft && !driveFolderId(draft) && <p className="text-xs text-danger">Não parece um link de pasta do Google Drive.</p>}
      {err && <p className="text-xs text-danger">{err}</p>}
      <div className="flex gap-2">
        <Button variant="primary" disabled={!driveFolderId(draft)} onClick={() => void save()}>Salvar</Button>
        {current && <Button variant="ghost" onClick={onDone}>Cancelar</Button>}
      </div>
    </div>
  );
}

/**
 * "Drive de Cifras": navega na pasta compartilhada e abre PDF, Word, Docs e imagens DENTRO do app.
 * Precisa da chave do Google (Ajustes › Drive de Cifras); sem ela, mostra a lista simples do Google.
 * `onProjectPdf`: no desktop, manda o PDF (ou Docs convertido) direto para a Projeção.
 */
export function DriveCifras({ className, onProjectPdf }: { className?: string; onProjectPdf?: (file: globalThis.File) => void }) {
  const cfg = useAppConfig((c) => c);
  const access = useAccess();
  const url = cfg.values.drive_folder_url ?? '';
  const apiKey = cfg.values.google_api_key ?? '';
  const rootId = driveFolderId(url);
  const canEdit = access.supreme;
  const [editing, setEditing] = useState(false);
  const [path, setPath] = useState<{ id: string; name: string }[]>([]);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<DriveFile | null>(null);
  const [projecting, setProjecting] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => { if (!cfg.loaded) void loadAppConfig(); }, [cfg.loaded]);
  useEffect(() => { setPath(rootId ? [{ id: rootId, name: 'Drive de Cifras' }] : []); setOpen(null); }, [rootId]);
  const folderId = path.at(-1)?.id;
  useEffect(() => {
    if (!folderId || !apiKey) return;
    let alive = true;
    setBusy(true); setErr(null);
    listDriveFolder(folderId, apiKey).then((f) => { if (alive) setFiles(f); }).catch((e) => { if (alive) { setErr((e as Error).message); setFiles([]); } }).finally(() => alive && setBusy(false));
    return () => { alive = false; };
  }, [folderId, apiKey, reload]);
  const shown = useMemo(() => (q ? files.filter((f) => norm(f.name).includes(norm(q))) : files), [files, q]);

  if (!cfg.loaded) return <div className={cn('flex items-center justify-center text-sm text-muted', className)}><Loader2 size={16} className="mr-2 animate-spin" /> Carregando…</div>;
  if (editing || !rootId) {
    if (!canEdit) return <div className={cn('rounded-xl border border-line p-4 text-sm text-muted', className)}><FolderOpen size={16} className="mr-1 inline" /> O Drive de Cifras ainda não foi configurado. Peça ao Pastor ou ao Administrador (Ajustes › Drive de Cifras).</div>;
    return <div className={className}><FolderForm onDone={() => setEditing(false)} /></div>;
  }

  const header = (
    <div className="flex flex-wrap items-center gap-2">
      <FolderOpen size={15} className="text-accent" /><span className="text-sm font-semibold">Drive de Cifras</span>
      <Button size="sm" className="ml-auto" onClick={() => openExternal(open ? driveOpenUrl(open) : `https://drive.google.com/drive/folders/${folderId ?? rootId}`)}><ExternalLink size={13} /> Abrir no Google Drive</Button>
      {canEdit && <Button size="sm" variant="ghost" onClick={() => setEditing(true)} title="Trocar a pasta"><Pencil size={13} /></Button>}
    </div>
  );

  // Sem chave do Google: lista simples do próprio Google (os arquivos abrem fora do app).
  if (!apiKey) {
    return (
      <div className={cn('flex h-full flex-col gap-2', className)}>
        {header}
        <iframe title="Drive de Cifras" src={`https://drive.google.com/embeddedfolderview?id=${rootId}#list`} className="min-h-0 w-full flex-1 rounded-xl border border-line bg-white" />
        <p className="text-[10px] text-muted">Para abrir os arquivos aqui dentro do app, o Pastor/Admin precisa colocar a chave do Google em Ajustes › Drive de Cifras.</p>
      </div>
    );
  }

  const project = async (f: DriveFile) => {
    if (!onProjectPdf) return;
    setProjecting(true); setErr(null);
    try {
      const blob = await downloadDriveFile(f, apiKey);
      const name = f.mimeType === 'application/pdf' ? f.name : `${f.name}.pdf`;
      onProjectPdf(new globalThis.File([blob], name, { type: 'application/pdf' }));
    } catch (e) { setErr((e as Error).message); }
    setProjecting(false);
  };

  return (
    <div className={cn('flex h-full min-h-0 flex-col gap-2', className)}>
      {header}
      {open ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(null)}><ArrowLeft size={14} /> Voltar</Button>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{open.name}</span>
            {onProjectPdf && canProject(open) && <Button size="sm" variant="primary" disabled={projecting} onClick={() => void project(open)}><MonitorPlay size={13} /> {projecting ? 'Baixando…' : 'Projetar'}</Button>}
          </div>
          <iframe key={open.id} title={open.name} src={drivePreviewUrl(open)} className="min-h-0 w-full flex-1 rounded-xl border border-line bg-white" allow="autoplay" />
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <nav className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto text-xs" aria-label="Pastas">
              {path.map((p, i) => (
                <span key={p.id} className="flex shrink-0 items-center">
                  {i > 0 && <ChevronRight size={12} className="text-muted" />}
                  <button className={cn('rounded px-1.5 py-0.5 hover:bg-surface-2', i === path.length - 1 ? 'font-semibold text-fg' : 'text-muted')} onClick={() => setPath(path.slice(0, i + 1))}>{p.name}</button>
                </span>
              ))}
            </nav>
            <div className="relative w-40 shrink-0">
              <Search size={13} className="absolute top-1/2 left-2 -translate-y-1/2 text-muted" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nesta pasta" className="h-8 pl-7 text-xs" aria-label="Buscar arquivo" />
            </div>
            <Button size="icon" variant="ghost" onClick={() => setReload((r) => r + 1)} aria-label="Atualizar"><RefreshCw size={14} className={busy ? 'animate-spin' : ''} /></Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-line">
            {err && <p className="p-4 text-sm text-danger">{err}</p>}
            {!err && busy && files.length === 0 && <p className="p-4 text-sm text-muted"><Loader2 size={14} className="mr-1 inline animate-spin" /> Abrindo a pasta…</p>}
            {!err && !busy && shown.length === 0 && <p className="p-4 text-sm text-muted">{q ? 'Nada com esse nome nesta pasta.' : 'Pasta vazia.'}</p>}
            {shown.map((f) => (
              <button key={f.id} className="flex w-full items-center gap-2.5 border-b border-line px-3 py-2 text-left text-sm last:border-0 hover:bg-surface-2"
                onClick={() => { if (f.mimeType === DRIVE_FOLDER) { setPath([...path, { id: f.id, name: f.name }]); setQ(''); } else setOpen(f); }}>
                {iconOf(f)}
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                {f.mimeType === DRIVE_FOLDER && <ChevronRight size={14} className="text-muted" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
