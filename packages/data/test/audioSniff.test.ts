import { describe, expect, it } from 'vitest';
import { sniffAudioMime } from '../src/stems';

describe('tipo do áudio baixado do YouTube', () => {
  it('reconhece M4A, WebM, Ogg e cai em MP3', () => {
    expect(sniffAudioMime(new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d]))).toBe('audio/mp4');
    expect(sniffAudioMime(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0]))).toBe('audio/webm');
    expect(sniffAudioMime(new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0, 0, 0, 0, 0]))).toBe('audio/ogg');
    expect(sniffAudioMime(new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0]))).toBe('audio/mpeg');
  });
});
