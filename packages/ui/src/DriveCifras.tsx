import { useState } from 'react';
import { ExternalLink, FolderOpen, Pencil } from 'lucide-react';
import { Button, Input } from './primitives';
import { openExternal } from './external';

const KEY = 'ibm.cifras.drive';

/** Pega o id da pasta de um link do Google Drive ("…/folders/<id>?usp=sharing"). */
export function driveFolderId(url: string): string | null {
  const m = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(url) ?? /[?&]id=([A-Za-z0-9_-]{10,})/.exec(url);
  return m ? m[1] : null;
}

/**
 * "Drive de Cifras": mostra a pasta compartilhada do Google Drive dentro do app (visualização
 * embutida do próprio Google). O link fica salvo neste aparelho.
 */
export function DriveCifras({ className }: { className?: string }) {
  const [url, setUrl] = useState(() => localStorage.getItem(KEY) ?? '');
  const [draft, setDraft] = useState(url);
  const [editing, setEditing] = useState(!url);
  const id = driveFolderId(url);
  const save = () => { localStorage.setItem(KEY, draft.trim()); setUrl(draft.trim()); setEditing(false); };

  return (
    <div className={className}>
      {editing || !id ? (
        <div className="space-y-2 rounded-xl border border-line p-4 text-sm">
          <div className="flex items-center gap-2 font-semibold"><FolderOpen size={16} /> Drive de Cifras</div>
          <p className="text-xs text-muted">Cole o link da pasta compartilhada do Google Drive (a pasta precisa estar como “qualquer pessoa com o link”).</p>
          <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="https://drive.google.com/drive/folders/..." aria-label="Link da pasta do Drive" />
          {draft && !driveFolderId(draft) && <p className="text-xs text-danger">Não parece um link de pasta do Google Drive.</p>}
          <Button variant="primary" disabled={!driveFolderId(draft)} onClick={save}>Salvar</Button>
        </div>
      ) : (
        <div className="flex h-full flex-col gap-2">
          <div className="flex items-center gap-2">
            <FolderOpen size={15} className="text-accent" /><span className="text-sm font-semibold">Drive de Cifras</span>
            <Button size="sm" className="ml-auto" onClick={() => openExternal(`https://drive.google.com/drive/folders/${id}`)}><ExternalLink size={13} /> Abrir no Google Drive</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)} title="Trocar link"><Pencil size={13} /></Button>
          </div>
          <iframe title="Drive de Cifras" src={`https://drive.google.com/embeddedfolderview?id=${id}#list`} className="min-h-[420px] w-full flex-1 rounded-xl border border-line bg-white" />
          <p className="text-[10px] text-muted">Os arquivos abrem no Google Drive. Se a lista não aparecer, use “Abrir no Google Drive”.</p>
        </div>
      )}
    </div>
  );
}
