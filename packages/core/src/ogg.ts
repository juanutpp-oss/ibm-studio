/**
 * Ogg Opus (RFC 7845) mínimo: empacota pacotes Opus (vindos do AudioEncoder do navegador) num arquivo .ogg
 * que o próprio navegador toca, e desempacota de volta (para decodificar com AudioDecoder onde
 * decodeAudioData não aceitar Ogg). Sem dependências.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
    t[i] = r >>> 0;
  }
  return t;
})();

export function oggCrc(bytes: Uint8Array): number {
  let crc = 0;
  for (let i = 0; i < bytes.length; i++) crc = ((crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ bytes[i]) & 0xff]) >>> 0;
  return crc >>> 0;
}

function page(packets: Uint8Array[], granule: number, serial: number, seq: number, flags: number): Uint8Array {
  const lacing: number[] = [];
  for (const p of packets) {
    let n = p.length;
    while (n >= 255) { lacing.push(255); n -= 255; }
    lacing.push(n);
  }
  const body = packets.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(27 + lacing.length + body);
  const dv = new DataView(out.buffer);
  out.set([0x4f, 0x67, 0x67, 0x53], 0); // OggS
  out[4] = 0; out[5] = flags;
  dv.setUint32(6, granule >>> 0, true);
  dv.setUint32(10, Math.floor(granule / 2 ** 32), true);
  dv.setUint32(14, serial, true);
  dv.setUint32(18, seq, true);
  out[26] = lacing.length;
  out.set(lacing, 27);
  let o = 27 + lacing.length;
  for (const p of packets) { out.set(p, o); o += p.length; }
  dv.setUint32(22, oggCrc(out), true);
  return out;
}

export interface OggOpusInfo { channels: number; preSkip: number; inputRate: number }

/** `frameSamples`: amostras (a 48 kHz) de cada pacote; o AudioEncoder usa 20 ms = 960 por padrão. */
export function muxOggOpus(packets: Uint8Array[], info: OggOpusInfo, frameSamples = 960, serial = 0x1b3e5d7): Uint8Array {
  const head = new Uint8Array(19);
  const hv = new DataView(head.buffer);
  head.set(new TextEncoder().encode('OpusHead'), 0);
  head[8] = 1; head[9] = info.channels;
  hv.setUint16(10, info.preSkip, true);
  hv.setUint32(12, info.inputRate, true);
  hv.setInt16(16, 0, true); head[18] = 0;
  const vendor = new TextEncoder().encode('IBM Studio');
  const tags = new Uint8Array(8 + 4 + vendor.length + 4);
  tags.set(new TextEncoder().encode('OpusTags'), 0);
  new DataView(tags.buffer).setUint32(8, vendor.length, true);
  tags.set(vendor, 12);
  const pages: Uint8Array[] = [page([head], 0, serial, 0, 0x02), page([tags], 0, serial, 1, 0)];
  let seq = 2, granule = 0, i = 0;
  while (i < packets.length) {
    const group: Uint8Array[] = [];
    let segs = 0;
    while (i < packets.length && group.length < 50) {
      const need = Math.floor(packets[i].length / 255) + 1;
      if (segs + need > 255) break;
      group.push(packets[i]); segs += need; i++; granule += frameSamples;
    }
    pages.push(page(group, granule + info.preSkip, serial, seq++, i >= packets.length ? 0x04 : 0));
  }
  if (!packets.length) pages.push(page([], info.preSkip, serial, seq, 0x04));
  const total = pages.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of pages) { out.set(p, o); o += p.length; }
  return out;
}

/** Lê um .ogg de Opus. Recusa páginas com CRC errado (arquivo corrompido ou alterado). */
export function demuxOggOpus(bytes: Uint8Array): OggOpusInfo & { packets: Uint8Array[] } {
  const packets: Uint8Array[] = [];
  let partial: Uint8Array[] = [];
  let o = 0;
  while (o + 27 <= bytes.length) {
    if (bytes[o] !== 0x4f || bytes[o + 1] !== 0x67 || bytes[o + 2] !== 0x67 || bytes[o + 3] !== 0x53) throw new Error('Arquivo Ogg inválido.');
    const n = bytes[o + 26];
    const lacing = bytes.subarray(o + 27, o + 27 + n);
    const bodyLen = lacing.reduce((s, x) => s + x, 0);
    const end = o + 27 + n + bodyLen;
    if (end > bytes.length) throw new Error('Arquivo Ogg incompleto.');
    const pg = bytes.slice(o, end);
    const want = new DataView(pg.buffer).getUint32(22, true);
    pg[22] = pg[23] = pg[24] = pg[25] = 0;
    if (oggCrc(pg) !== want) throw new Error('Arquivo Ogg corrompido (CRC).');
    let b = o + 27 + n;
    for (const len of lacing) {
      partial.push(bytes.subarray(b, b + len)); b += len;
      if (len < 255) {
        const size = partial.reduce((s, x) => s + x.length, 0);
        const pk = new Uint8Array(size);
        let q = 0;
        for (const x of partial) { pk.set(x, q); q += x.length; }
        packets.push(pk); partial = [];
      }
    }
    o = end;
  }
  const head = packets[0];
  if (!head || new TextDecoder().decode(head.subarray(0, 8)) !== 'OpusHead') throw new Error('Não é um arquivo Opus.');
  const hv = new DataView(head.buffer, head.byteOffset, head.byteLength);
  return { channels: head[9], preSkip: hv.getUint16(10, true), inputRate: hv.getUint32(12, true), packets: packets.slice(2) };
}
