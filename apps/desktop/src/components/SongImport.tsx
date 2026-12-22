import { useEffect, useState } from 'react';
import { Copy, FileUp } from 'lucide-react';
import { unzipSync, strFromU8 } from 'fflate';
import { emptySong, useStudio } from '@ibm/data';
import { isSameSong, parseSongTxt, syncLegacyFields } from '@ibm/core';
import { HOLYRICS_EXPORT_SCRIPT } from '@ibm/core';
import { Badge, Button, Dialog } from '@ibm/ui';
import { applyHolyricsImport, bytesOf, importHbac, previewHolyricsJson, scanHbac, zipFileName, type HbacSummary, type JsonPreview } from '../features/projecao/holyricsImport';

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

  // Holyrics: .hbac (mídias) e .json exportado (músicas e temas). Lidos aos pedaços: o .hbac pode ter vários GB.
  const [hbac, setHbac] = useState<{ file: File; sum: HbacSummary } | null>(null);
  const [hjson, setHjson] = useState<(JsonPreview & { text: string }) | null>(null);
  const [replace, setReplace] = useState(false);
  const [sel, setSel] = useState({ backgrounds: true, images: true, pdfs: true });
  const [vids, setVids] = useState<Set<string>>(new Set());
  const [showVids, setShowVids] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);

  async function handle(all: File[]) {
    setDone(''); setErr(''); setHbac(null); setHjson(null);
    const isH = (f: File) => /\.(hbac|json)$/i.test(f.name);
    const files = all.filter((f) => !isH(f));
    for (const f of all.filter(isH)) {
      try {
        if (/\.hbac$/i.test(f.name)) { const sum = await scanHbac(f); setHbac({ file: f, sum }); setVids(new Set(sum.videos.map((v) => v.name))); }
        else { const text = await f.text(); setHjson({ ...(await previewHolyricsJson(text)), text }); }
      } catch (e) { setErr(`${f.name}: ${(e as Error).message}`); }
    }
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

  async function importHolyrics() {
    const msgs: string[] = [];
    try {
      if (hbac) {
        const r = await importHbac(hbac.file, hbac.sum, { ...sel, videos: vids }, (d, t, name) => setBusy(`Copiando ${Math.min(d + 1, t)}/${t}${name ? ` · ${name}` : ''}`));
        msgs.push(`${r.added} arquivo(s) de mídia copiados para este computador${r.pdfs ? ` · ${r.pdfs} PDF(s) viraram slides` : ''}${r.skipped ? ` · ${r.skipped} já estavam` : ''}${r.failed.length ? ` · não consegui abrir: ${r.failed.slice(0, 5).join(', ')}${r.failed.length > 5 ? '…' : ''}` : ''}`);
      }
      if (hjson) {
        setBusy('Gravando músicas e temas…');
        // refaz a prévia para ligar os temas aos fundos que acabaram de entrar
        const r = applyHolyricsImport(hbac ? await previewHolyricsJson(hjson.text) : hjson, { replace });
        msgs.push(`${r.songs} música(s) e ${r.themes} tema(s) importados`);
      }
      setDone(msgs.join(' · ') + '.');
      setHbac(null); setHjson(null);
    } catch (e) { setErr((e as Error).message); }
    setBusy('');
  }

  const news = parsed.filter((p) => !p.dup).length;
  const hasH = !!hbac || !!hjson;
  const mb = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} GB` : `${Math.max(1, Math.round(n / 1024 ** 2))} MB`);
  const hs = hbac?.sum;
  const chosenBytes = hs ? (sel.backgrounds ? hs.mediaBytes : 0) + (sel.images ? bytesOf(hs.images) : 0) + (sel.pdfs ? bytesOf(hs.pdfs) : 0) + bytesOf(hs.videos.filter((v) => vids.has(v.name))) : 0;
  return (
    <>
      {drag && (
        <div className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center bg-accent/15 backdrop-blur-sm">
          <div className="rounded-2xl border-2 border-dashed border-accent bg-surface px-10 py-8 text-center">
            <FileUp className="mx-auto mb-2 text-accent" />
            <div className="font-semibold">Solte para importar músicas</div>
            <div className="text-xs text-muted">Backup do Holyrics (.hbac / .json), .txt ou .zip</div>
          </div>
        </div>
      )}
      <input id="song-import-input" type="file" multiple accept=".hbac,.json,.txt,.zip,*/*" className="hidden" onChange={(e) => { void handle(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      <Dialog open={open} onClose={() => setOpen(false)} title={hbac || hjson ? "Importar do Holyrics" : "Importar músicas"}
        footer={<><Button variant="ghost" disabled={!!busy} onClick={() => setOpen(false)}>Fechar</Button>
          {hasH && <Button variant="primary" disabled={!!busy} onClick={() => void importHolyrics()}>{busy ? 'Importando…' : 'Importar do Holyrics'}</Button>}
          {!hasH && news > 0 && <Button variant="primary" onClick={importAll}>Importar {news} música(s)</Button>}</>}>
        <div className="space-y-3 text-sm">
          {done && <p className="text-ok">{done}</p>}
          {err && <p className="text-xs text-danger">{err}</p>}
          {busy && <p className="text-xs text-accent">{busy}</p>}
          {hbac && hs && (
            <div className="space-y-1.5 rounded-lg border border-line p-2.5 text-xs">
              <b>Backup do Holyrics: {hbac.file.name}</b> <span className="text-muted">({mb(hbac.file.size)})</span>
              <label className="flex items-center gap-2"><input type="checkbox" disabled={!!busy} checked={sel.backgrounds} onChange={(e) => setSel({ ...sel, backgrounds: e.target.checked })} /> <span><b>{hs.media.length} fundos dos temas</b> (vídeos e imagens de fundo, {mb(hs.mediaBytes)})</span></label>
              {hs.images.length > 0 && <label className="flex items-center gap-2"><input type="checkbox" disabled={!!busy} checked={sel.images} onChange={(e) => setSel({ ...sel, images: e.target.checked })} /> <span><b>{hs.images.length} imagens</b> da igreja ({mb(bytesOf(hs.images))})</span></label>}
              {hs.pdfs.length > 0 && <label className="flex items-center gap-2"><input type="checkbox" disabled={!!busy} checked={sel.pdfs} onChange={(e) => setSel({ ...sel, pdfs: e.target.checked })} /> <span><b>{hs.pdfs.length} PDF(s)</b> viram slides na Projeção ({mb(bytesOf(hs.pdfs))})</span></label>}
              {hs.videos.length > 0 && (
                <div>
                  <label className="flex items-center gap-2"><input type="checkbox" disabled={!!busy} checked={vids.size === hs.videos.length} ref={(el) => { if (el) el.indeterminate = vids.size > 0 && vids.size < hs.videos.length; }} onChange={(e) => setVids(new Set(e.target.checked ? hs.videos.map((v) => v.name) : []))} />
                    <span><b>{hs.videos.length} vídeos</b> da igreja ({vids.size} marcados · {mb(bytesOf(hs.videos.filter((v) => vids.has(v.name))))})</span>
                    <button className="text-accent underline" onClick={() => setShowVids(!showVids)}>{showVids ? 'esconder lista' : 'escolher'}</button></label>
                  {showVids && (
                    <div className="mt-1 ml-5 max-h-48 space-y-0.5 overflow-y-auto rounded border border-line p-1.5">
                      {hs.videos.map((v) => (
                        <label key={v.name} className="flex items-center gap-2">
                          <input type="checkbox" disabled={!!busy} checked={vids.has(v.name)} onChange={(e) => { const n = new Set(vids); if (e.target.checked) n.add(v.name); else n.delete(v.name); setVids(n); }} />
                          <span className="flex-1 truncate">{zipFileName(v)}</span><span className="text-muted">{mb(v.size)}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="text-muted">Total escolhido: <b>{mb(chosenBytes)}</b>, guardado neste computador (aparece em Mídia › Projeção › Mídias e nos Temas).</div>
              {(hs.presentations.length > 0 || hs.audios.length > 0) && (
                <div className="text-warn">Ficam de fora por enquanto: {hs.presentations.length > 0 && <>{hs.presentations.length} apresentações PowerPoint (o app ainda não abre .pptx — no PowerPoint, “Salvar como PDF” e importe em Projeção › PDF em slides)</>}{hs.presentations.length > 0 && hs.audios.length > 0 && '; '}{hs.audios.length > 0 && <>{hs.audios.length} áudio(s)</>}.</div>
              )}
              <div className="text-muted">Também ficam fora: Bíblias (direitos autorais), programas (.exe/.jar) e arquivos internos do Holyrics.</div>
              {!hjson && <div className="text-warn">As <b>músicas e os temas</b> ficam protegidos (criptografados) dentro do backup. Para trazê-los, exporte pelo próprio Holyrics (abaixo).</div>}
            </div>
          )}
          {hjson && (
            <div className="space-y-1 rounded-lg border border-line p-2.5 text-xs">
              <b>Exportação do Holyrics</b>
              <div>✓ <b>{hjson.songs.length} música(s)</b> com letra ({hjson.newSongs} nova(s){hjson.sameSongs ? `, ${hjson.sameSongs} já no repertório` : ''})</div>
              <div>✓ <b>{hjson.themes.length} tema(s)</b>{hjson.missingBg && !hbac ? ` · ${hjson.missingBg} usam fundo que ainda não está neste computador (solte o .hbac junto)` : ''}</div>
              {hjson.sameSongs > 0 && <label className="flex items-center gap-2"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Atualizar as que já existem com a letra do Holyrics</label>}
            </div>
          )}
          {hasH && !hjson && (
            <div className="space-y-1.5 rounded-lg border border-accent/30 bg-accent/5 p-2.5 text-xs">
              <b>Trazer músicas e temas (no computador que tem o Holyrics):</b>
              <ol className="list-decimal space-y-0.5 pl-4">
                <li>No Holyrics, abra o recurso de <b>JavaScript</b> (menu de ferramentas/extras — o nome pode variar conforme a versão).</li>
                <li>Cole o script abaixo e execute. Ele só <b>lê</b>; não altera nada no Holyrics.</li>
                <li>Arraste o arquivo <b>ibm-studio-holyrics.json</b> gerado para esta janela (junto com o .hbac).</li>
              </ol>
              <Button size="sm" onClick={() => { void navigator.clipboard.writeText(HOLYRICS_EXPORT_SCRIPT).then(() => setCopied(true)); }}><Copy size={12} /> {copied ? 'Script copiado' : 'Copiar script de exportação'}</Button>
            </div>
          )}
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
              O app lê músicas em <b>.txt</b> (soltas ou num .zip), o backup <b>.hbac</b> e o <b>.json</b> exportado pelo Holyrics.
            </div>
          )}
          {!parsed.length && !unknown.length && !done && !hasH && !err && <p className="text-xs text-muted">Nenhuma música com letra encontrada nos arquivos.</p>}
        </div>
      </Dialog>
    </>
  );
}

/** Abre o seletor de arquivos da importação (para um botão). */
export const openSongImport = () => document.getElementById('song-import-input')?.click();
