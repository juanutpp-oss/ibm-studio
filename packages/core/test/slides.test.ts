import { describe, expect, it } from 'vitest';
import { applySlideOp, slideSourceIndex } from '../src/songs';
import type { Song } from '../src/types';

const song = (arr: number[] = []) => ({
  id: 's', title: 'T', artist: 'A', lyrics_slides: [{ label: 'V1', text: 'a' }, { label: 'R', text: 'b' }, { label: 'V2', text: 'c' }], arrangement: arr,
} as unknown as Song);

describe('editar slides', () => {
  it('edita e apaga mantendo a ordem de apresentação', () => {
    expect(applySlideOp(song(), { type: 'edit', idx: 1, slide: { label: 'R', text: 'B!' } }).lyrics_slides[1].text).toBe('B!');
    const d = applySlideOp(song([0, 1, 2, 1]), { type: 'delete', idx: 0 });
    expect(d.lyrics_slides.map((x) => x.label)).toEqual(['R', 'V2']);
    expect(d.arrangement).toEqual([0, 1, 0]);
  });
  it('duplica e insere', () => {
    const dup = applySlideOp(song([0, 1, 2, 1]), { type: 'duplicate', idx: 1 });
    expect(dup.lyrics_slides.map((x) => x.text)).toEqual(['a', 'b', 'b', 'c']);
    expect(dup.arrangement).toEqual([0, 1, 3, 1]);
    const ins = applySlideOp(song(), { type: 'insertAfter', idx: 2, slide: { label: 'Final', text: 'z' } });
    expect(ins.lyrics_slides.at(-1)?.label).toBe('Final');
  });
  it('acha o slide de origem pela posição', () => {
    expect(slideSourceIndex(song([0, 1, 2, 1]), 3)).toBe(1);
    expect(slideSourceIndex(song(), 2)).toBe(2);
    expect(slideSourceIndex(song(), 5)).toBe(-1);
  });
});
