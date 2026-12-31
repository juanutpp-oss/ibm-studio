import { describe, expect, it } from 'vitest';
import { DEFAULT_SONG_SEC, groupServiceItems, newVersion, sameSong, songItemDuration, withSongDuration, type ServiceItem, type Song } from '../src';

const song = (p: Partial<Song> = {}): Song => ({ id: 's1', title: 'Bendito é o Rei', artist: 'Ministério X', original_key: 'C', ibm_key: 'C', bpm: 0, time_signature: '4/4', lyrics_slides: [], chords_text: '', ...p });

describe('duração real das músicas', () => {
  it('sem duração usa 5:00; com duração usa a real', () => {
    expect(songItemDuration(song())).toBe(DEFAULT_SONG_SEC);
    expect(songItemDuration(withSongDuration(song(), 480))).toBe(480);
  });
  it('respeita a versão escolhida', () => {
    const s = song({ versions: [newVersion({ id: 'a', duration_sec: 300 }), newVersion({ id: 'b', duration_sec: 600 })] });
    expect(songItemDuration(s, 'b')).toBe(600);
    expect(songItemDuration(s)).toBe(300);
  });
  it('compara títulos sem acento, sem "(Ao Vivo)" e com artista contido', () => {
    expect(sameSong('Bendito é o Rei', 'Ministério X', 'Bendito E O Rei (Ao Vivo)', 'Ministério X & Fulano')).toBe(true);
    expect(sameSong('Bendito é o Rei', 'Ministério X', 'Bendito', 'Ministério X')).toBe(false);
    expect(sameSong('Bendito é o Rei', 'Ministério X', 'Bendito é o Rei', 'Outra Banda')).toBe(false);
  });
  it('o Bloco de Louvor soma o tempo real das músicas (8 + 5 + 10 = 23 min)', () => {
    const it = (id: string, p: Partial<ServiceItem>): ServiceItem => ({ id, event_id: 'e', order_index: 0, type: 'note', title: id, duration_sec: 0, ...p });
    const items = [it('b', { title: 'Bloco de Louvor', duration_sec: 300 }), it('m1', { parent_id: 'b', order_index: 1, type: 'song', duration_sec: 480 }),
      it('m2', { parent_id: 'b', order_index: 2, type: 'song', duration_sec: 300 }), it('m3', { parent_id: 'b', order_index: 3, type: 'song', duration_sec: 600 })];
    expect(groupServiceItems(items)[0].duration).toBe(23 * 60);
  });
});
