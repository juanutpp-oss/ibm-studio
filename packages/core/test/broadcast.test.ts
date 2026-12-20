import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { containFit, coverCrop, defaultScenes, gradientStops, moveSource, obsAuth, wrapLines } from '../src/broadcast';

describe('Transmissão', () => {
  it('autenticação do OBS confere com a fórmula do obs-websocket v5', async () => {
    const secret = createHash('sha256').update('senha' + 'SALT').digest('base64');
    const expected = createHash('sha256').update(secret + 'CHAL').digest('base64');
    expect(await obsAuth('senha', 'SALT', 'CHAL')).toBe(expected);
  });
  it('recorta (cover) e encaixa (contain)', () => {
    expect(coverCrop(1920, 1080, 100, 100)).toEqual({ sx: 420, sy: 0, sw: 1080, sh: 1080 });
    expect(containFit(1000, 500, 100, 100)).toEqual({ dx: 0, dy: 25, dw: 100, dh: 50 });
  });
  it('quebra linhas e lê cores de gradiente', () => {
    expect(wrapLines('a bb ccc\ndd', 4, (s) => s.length)).toEqual(['a bb', 'ccc', 'dd']);
    expect(gradientStops('radial-gradient(ellipse, #1e3a8a 0%, rgba(1,2,3,.5) 100%)')).toEqual(['#1e3a8a', 'rgba(1,2,3,.5)']);
  });
  it('cenas padrão e ordem das fontes', () => {
    const sc = defaultScenes();
    expect(sc.map((s) => s.name)).toContain('Louvor');
    const src = sc[0].sources;
    expect(moveSource(src, src[2].id, -1)[1].id).toBe(src[2].id);
    expect(moveSource(src, src[0].id, -1)).toBe(src);
  });
});
