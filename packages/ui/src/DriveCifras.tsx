import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink, FileText, FolderOpen, Link2, Loader2, MonitorPlay, Pencil, X } from 'lucide-react';
import { driveFileFromUrl, driveFolderId, driveOpenUrl, drivePreviewUrl, loadAppConfig, setAppConfig, useAppConfig, type DriveFile } from '@ibm/data';
import { Button, Input } from './primitives';
import { openExternal } from './external';
import { useAccess } from './access';
import { cn } from './cn';

type Recent = { id: string; mimeType: string; name: string };
const RECENT_KEY = 'ibm-drive-recent';
const loadRecent = (): Recent[] => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as Recent[]; } catch { return []; } };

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
 * "Drive de Cifras" SEM a API do Google (nada pago, nenhuma chave):
 * - a lista da pasta vem da visualização pública do próprio Drive (embeddedfolderview);
 * - para ver um arquivo dentro do app, cola-se o link dele ("Copiar link" no Drive);
 * - para projetar, escolhe-se o PDF baixado do Drive (no desktop vai direto para a Projeção).
 */
export function DriveCifras({ className, onProjectPdf }: { className?: string; onProjectPdf?: (file: globalThis.File) => void }) {
  const cfg = useAppConfig((c) => c);
  const access = useAccess();
  const rootId = driveFolderId(cfg.values.drive_folder_url ?? '');
  const canEdit = access.supreme;
  const [editing, setEditing] = useState(false);
  const [link, setLink] = useState('');
  const [open, setOpen] = useState<Recent | null>(null);
  const [recent, setRecent] = useState<Recent[]>(loadRecent);
  const pick = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!cfg.loaded) void loadAppConfig(); }, [cfg.loaded]);

  if (!cfg.loaded) return <div className={cn('flex items-center justify-center text-sm text-muted', className)}><Loader2 size={16} className="mr-2 animate-spin" /> Carregando…</div>;
  if (editing || !rootId) {
    if (!canEdit) return <div className={cn('rounded-xl border border-line p-4 text-sm text-muted', className)}><FolderOpen size={16} className="mr-1 inline" /> O Drive de Cifras ainda não foi configurado. Peça ao Pastor ou ao Administrador (Configurações › Conexões).</div>;
    return <div className={className}><FolderForm onDone={() => setEditing(false)} /></div>;
  }

  const parsed = driveFileFromUrl(link);
  const remember = (r: Recent) => { const next = [r, ...recent.filter((x) => x.id !== r.id)].slice(0, 8); setRecent(next); localStorage.setItem(RECENT_KEY, JSON.stringify(next)); };
  const openLink = () => {
    if (!parsed) return;
    const name = window.prompt('Nome para lembrar deste arquivo (opcional):', '')?.trim() || `Arquivo ${parsed.id.slice(0, 6)}`;
    const r = { ...parsed, name }; remember(r); setOpen(r); setLink('');
  };
  const forget = (id: string) => { const next = recent.filter((x) => x.id !== id); setRecent(next); localStorage.setItem(RECENT_KEY, JSON.stringify(next)); };

  return (
    <div className={cn('flex h-full min-h-0 flex-col gap-2', className)}>
      <div className="flex flex-wrap items-center gap-2">
        {open ? <Button size="sm" variant="ghost" onClick={() => setOpen(null)}><ArrowLeft size={14} /> Pasta</Button> : <FolderOpen size={15} className="text-accent" />}
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{open ? open.name : 'Drive de Cifras'}</span>
        {onProjectPdf && <Button size="sm" variant="primary" onClick={() => pick.current?.click()} title="Escolha o PDF que você baixou do Drive"><MonitorPlay size={13} /> Projetar PDF</Button>}
        <Button size="sm" onClick={() => openExternal(open ? driveOpenUrl(open) : `https://drive.google.com/drive/folders/${rootId}`)}><ExternalLink size={13} /> Abrir no Drive</Button>
        {canEdit && !open && <Button size="sm" variant="ghost" onClick={() => setEditing(true)} title="Trocar a pasta"><Pencil size={13} /></Button>}
        <input ref={pick} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f && onProjectPdf) onProjectPdf(f); e.target.value = ''; }} />
      </div>

      {open
        ? <iframe key={open.id} title={open.name} src={drivePreviewUrl(open as Pick<DriveFile, 'id' | 'mimeType'>)} className="min-h-0 w-full flex-1 rounded-xl border border-line bg-white" allow="autoplay" />
        : <iframe title="Pasta do Drive de Cifras" src={`https://drive.google.com/embeddedfolderview?id=${rootId}#list`} className="min-h-0 w-full flex-1 rounded-xl border border-line bg-white" />}

      {!open && (
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <Input value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') openLink(); }} placeholder="Cole aqui o link de um arquivo para ver dentro do app" aria-label="Link do arquivo do Drive" />
            <Button disabled={!parsed} onClick={openLink}><Link2 size={13} /> Ver</Button>
          </div>
          {link && !parsed && <p className="text-[11px] text-danger">Não parece um link de arquivo do Google Drive ou Docs.</p>}
          {recent.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {recent.map((r) => (
                <span key={r.id} className="inline-flex items-center gap-1 rounded-full border border-line py-0.5 pr-1 pl-2 text-xs">
                  <button className="inline-flex items-center gap-1 hover:text-accent" onClick={() => setOpen(r)}><FileText size={12} />{r.name}</button>
                  <button className="rounded-full p-0.5 text-muted hover:text-danger" title="Tirar da lista" onClick={() => forget(r.id)}><X size={11} /></button>
                </span>
              ))}
            </div>
          )}
          <p className="text-[10px] text-muted">Na lista, clique no arquivo para abrir no navegador. Para ver aqui dentro: no Drive, botão direito no arquivo › Compartilhar › Copiar link, e cole acima.{onProjectPdf ? ' Para projetar: baixe o PDF (⋮ › Fazer download) e use “Projetar PDF”.' : ''}</p>
        </div>
      )}
    </div>
  );
}
