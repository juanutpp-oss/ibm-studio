import { describe, expect, it } from 'vitest';
import { demuxOggOpus, muxOggOpus, oggCrc } from '../src';

describe('Ogg Opus', () => {
  it('CRC do Ogg (polinômio 0x04c11db7, sem reflexão)', () => {
    expect(oggCrc(new TextEncoder().encode('123456789'))).toBe(0x89a1897f);
  });
  it('empacota e desempacota pacotes de qualquer tamanho (inclusive > 255 bytes)', () => {
    const pk = [new Uint8Array(10).fill(1), new Uint8Array(255).fill(2), new Uint8Array(600).fill(3), new Uint8Array(0)];
    const many = Array.from({ length: 130 }, (_, i) => pk[i % pk.length]);
    const d = demuxOggOpus(muxOggOpus(many, { channels: 2, preSkip: 312, inputRate: 44100 }));
    expect(d).toMatchObject({ channels: 2, preSkip: 312, inputRate: 44100 });
    expect(d.packets.map((p) => p.length)).toEqual(many.map((p) => p.length));
  });
  it('recusa arquivo alterado', () => {
    const f = muxOggOpus([new Uint8Array(40).fill(7)], { channels: 1, preSkip: 312, inputRate: 48000 });
    f[f.length - 5] ^= 0xff;
    expect(() => demuxOggOpus(f)).toThrow(/CRC/);
  });
});
