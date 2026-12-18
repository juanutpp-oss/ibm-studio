import { useEffect, useState } from 'react';
import { FileUp } from 'lucide-react';
import { unzipSync, strFromU8 } from 'fflate';
import { emptySong, useStudio } from '@ibm/data';
import { isSameSong, parseSongTxt, syncLegacyFields } from '@ibm/core';
import { Badge, Button, Dialog } from '@ibm/ui';

interface Parsed { file: string; title: string; artist: string; slides: number; dup: boolean; lyrics: ReturnType<typeof parseSongTxt>['slides'] }

/** Texto em UTF-8; se vier com caracteres inválidos, tenta Windows-1252 (comum em exportações antigas). */
function decode(bytes: Uint8Array): string {
  const utf = new TextDecoder('utf-8').decode(bytes);
  return utf.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(bytes) : utf;
}

async function readFiles(files: File[]): Promise<{ texts: { name: string; text: string }[]; unknown: string[] }> {
  const texts: { name: string; text: string }[] = [];
  const unknown: string[] = [];
  for (const f of files) {
    const lower = f.name.toLowerCase();
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (lower.endsWith('.txt')) texts.push({ name: f.name, text: decode(bytes) });
    else if (lower.endsWith('.zip')) {
      try {
        const inner = unzipSync(bytes, { filter: (x) => x.name.toLowerCase().endsWith('.txt') });
        for (const [name, data] of Object.entries(inner)) texts.push({ name, text: decode(data) });
        if (!Object.keys(inner).length) unknown.push(f.name);
      } catch { unknown.push(f.name); }
    } else unknown.push(f.name);
  }
  return { texts, unknown };
}

/**
 * Importar músicas (backup do Holyrics e outros programas).
 * Hoje lê músicas em .txt (soltas ou dentro de .zip). Outros formatos aparecem como "não reconhecido".
 * Abre sozinho quando arquivos são arrastados para a janela.
 */
export function SongImportDropZone() {
  const songs = useStudio((s) => s.songs);
  const upsert = useStudio((s) => s.upsert);
  const [open, setOpen] = useState(false);
  const [drag, setDrag] = useState(false);
  const [parsed, setParsed] = useState<Parsed[]>([]);
  const [unknown, setUnknown] = useState<string[]>([]);
  const [done, setDone] = useState('');

  async function handle(files: File[]) {
    setDone('');
    const { texts, unknown: u } = await readFiles(files);
    setUnknown(u);
    setParsed(texts.map(({ name, text }) => {
      const r = parseSongTxt(name, text);
      return { file: name, title: r.title, artist: r.artist, slides: r.slides.length, lyrics: r.slides, dup: songs.some((x) => isSameSong(x, r)) };
    }).filter((p) => p.title && p.slides > 0));
    setOpen(true);
  }

  useEffect(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const over = (e: DragEvent) => { if (hasFiles(e)) { e.preventDefault(); setDrag(true); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDrag(false); };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      // campos de arquivo (ex.: importar Bíblia, mídias) tratam o próprio drop
      if ((e.target as HTMLElement)?.closest?.('input[type=file],[data-own-drop]')) return;
      e.preventDefault(); setDrag(false);
      void handle(Array.from(e.dataTransfer?.files ?? []));
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
  });

  function importAll() {
    let n = 0;
    for (const p of parsed) {
      if (p.dup) continue;
      const song = emptySong(p.title, p.artist);
      upsert('songs', syncLegacyFields({ ...song, lyrics_slides: p.lyrics }));
      n++;
    }
    setDone(`${n} música(s) importada(s) para o repertório.`);
    setParsed([]);
  }

  const news = parsed.filter((p) => !p.dup).length;
  return (
    <>
      {drag && (
        <div className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center bg-accent/15 backdrop-blur-sm">
          <div className="rounded-2xl border-2 border-dashed border-accent bg-surface px-10 py-8 text-center">
            <FileUp className="mx-auto mb-2 text-accent" />
            <div className="font-semibold">Solte para importar músicas</div>
            <div className="text-xs text-muted">Arquivos .txt ou .zip (backup do Holyrics e outros)</div>
          </div>
        </div>
      )}
      <input id="song-import-input" type="file" multiple accept=".txt,.zip,*/*" className="hidden" onChange={(e) => { void handle(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      <Dialog open={open} onClose={() => setOpen(false)} title="Importar músicas"
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Fechar</Button>{news > 0 && <Button variant="primary" onClick={importAll}>Importar {news} música(s)</Button>}</>}>
        <div className="space-y-3 text-sm">
          {done && <p className="text-ok">{done}</p>}
          {parsed.length > 0 && (
            <div className="max-h-80 space-y-1 overflow-y-auto rounded-lg border border-line p-2">
              {parsed.map((p) => (
                <div key={p.file} className="flex items-center gap-2 text-xs">
                  <span className="flex-1 truncate"><b>{p.title}</b>{p.artist && <span className="text-muted"> · {p.artist}</span>}</span>
                  <span className="text-muted">{p.slides} slides</span>
                  {p.dup && <Badge tone="warn">já existe</Badge>}
                </div>
              ))}
            </div>
          )}
          {unknown.length > 0 && (
            <div className="rounded-lg border border-warn/30 bg-warn/5 p-2.5 text-xs">
              <b>Formato ainda não reconhecido:</b> {unknown.join(', ')}.<br />
              Hoje o app lê músicas em <b>.txt</b> (soltas ou num .zip). Para ler o backup do Holyrics direto, precisamos de um arquivo de exemplo desse backup.
            </div>
          )}
          {!parsed.length && !unknown.length && !done && <p className="text-xs text-muted">Nenhuma música com letra encontrada nos arquivos.</p>}
        </div>
      </Dialog>
    </>
  );
}

/** Abre o seletor de arquivos da importação (para um botão). */
export const openSongImport = () => document.getElementById('song-import-input')?.click();
