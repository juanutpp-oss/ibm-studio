// Leitura de ZIP grande (ex.: backup .hbac do Holyrics, vários GB) SEM carregar o arquivo inteiro na memória:
// lê só o índice (diretório central) e depois cada arquivo escolhido, pedaço por pedaço (File.slice).
// Suporta ZIP64 (arquivos > 4 GB). Nada é executado: só bytes.

export interface ZipEntry { name: string; method: number; csize: number; size: number; local: number }

const u16 = (v: DataView, o: number) => v.getUint16(o, true);
const u32 = (v: DataView, o: number) => v.getUint32(o, true);
const u64 = (v: DataView, o: number) => u32(v, o) + u32(v, o + 4) * 2 ** 32;

async function bytes(file: Blob, start: number, end: number): Promise<DataView> {
  return new DataView(await file.slice(start, end).arrayBuffer());
}

/** Lista os arquivos do ZIP (só o índice). */
export async function listZipEntries(file: Blob): Promise<ZipEntry[]> {
  const tailLen = Math.min(file.size, 22 + 0xffff + 20);
  const tail = await bytes(file, file.size - tailLen, file.size);
  let e = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Não é um arquivo .hbac/.zip válido (ou o download veio incompleto).');
  let count = u16(tail, e + 10);
  let cdSize = u32(tail, e + 12);
  let cdOff = u32(tail, e + 16);
  // ZIP64: o localizador fica logo antes do fim do diretório
  if ((cdOff === 0xffffffff || count === 0xffff) && e >= 20 && u32(tail, e - 20) === 0x07064b50) {
    const z64off = u64(tail, e - 20 + 8);
    const z = await bytes(file, z64off, z64off + 56);
    if (u32(z, 0) !== 0x06064b50) throw new Error('Índice ZIP64 inválido.');
    count = u64(z, 32); cdSize = u64(z, 40); cdOff = u64(z, 48);
  }
  const cd = await bytes(file, cdOff, cdOff + cdSize);
  const dec = new TextDecoder();
  const out: ZipEntry[] = [];
  let p = 0;
  for (let n = 0; n < count && p + 46 <= cd.byteLength; n++) {
    if (u32(cd, p) !== 0x02014b50) throw new Error('Índice do backup corrompido.');
    const method = u16(cd, p + 10);
    let csize = u32(cd, p + 20), size = u32(cd, p + 24);
    const nl = u16(cd, p + 28), xl = u16(cd, p + 30), cl = u16(cd, p + 32);
    let local = u32(cd, p + 42);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nl));
    // campo extra ZIP64 (0x0001) com os valores de 64 bits
    let x = p + 46 + nl;
    const xend = x + xl;
    while (x + 4 <= xend) {
      const id = u16(cd, x), len = u16(cd, x + 2);
      if (id === 0x0001) {
        let q = x + 4;
        if (size === 0xffffffff) { size = u64(cd, q); q += 8; }
        if (csize === 0xffffffff) { csize = u64(cd, q); q += 8; }
        if (local === 0xffffffff) { local = u64(cd, q); }
      }
      x += 4 + len;
    }
    out.push({ name, method, csize, size, local });
    p += 46 + nl + xl + cl;
  }
  return out;
}

/** Bytes de UM arquivo do ZIP (sem compressão ou deflate). `maxSize` protege contra "zip bomb". */
export async function readZipEntry(file: Blob, e: ZipEntry, maxSize = 1.5 * 1024 ** 3): Promise<Blob> {
  if (e.size > maxSize) throw new Error(`${e.name}: grande demais (${Math.round(e.size / 1024 ** 2)} MB).`);
  const h = await bytes(file, e.local, e.local + 30);
  if (u32(h, 0) !== 0x04034b50) throw new Error(`${e.name}: cabeçalho inválido.`);
  const start = e.local + 30 + u16(h, 26) + u16(h, 28);
  const raw = file.slice(start, start + e.csize);
  if (e.method === 0) return raw;
  if (e.method !== 8) throw new Error(`${e.name}: compressão ${e.method} não suportada.`);
  const stream = raw.stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).blob();
}
