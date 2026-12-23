// PDF → slides: cada página vira uma imagem (JPEG) guardada neste computador (IndexedDB).
// pdf.js só carrega quando alguém importa um PDF (versão "legacy", compatível com WebView2 mais antigos).
export async function loadPdfjs() {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

export interface PdfDeck { id: string; name: string; pages: string[]; createdAt: number }

const DB = 'ibm-pdf-decks', STORE = 'decks';
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
export const listDecks = () => tx<PdfDeck[]>('readonly', (s) => s.getAll() as IDBRequest<PdfDeck[]>).then((l) => l.sort((a, b) => b.createdAt - a.createdAt));
export const getDeck = (id: string) => tx<PdfDeck | undefined>('readonly', (s) => s.get(id) as IDBRequest<PdfDeck | undefined>);
export const saveDeck = (d: PdfDeck) => tx('readwrite', (s) => s.put(d));
export const deleteDeck = (id: string) => tx('readwrite', (s) => s.delete(id));

/** Renderiza as páginas em ~1920 px de largura (bom para telão Full HD). */
export async function pdfToDeck(file: File, onPage?: (done: number, total: number) => void, width = 1920): Promise<PdfDeck> {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const pages: string[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(4, width / base.width) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      pages.push(canvas.toDataURL('image/jpeg', 0.86));
      page.cleanup();
      onPage?.(n, doc.numPages);
    }
  } finally {
    await task.destroy();
  }
  return { id: `pdf_${Date.now().toString(36)}`, name: file.name.replace(/\.pdf$/i, ''), pages, createdAt: Date.now() };
}
