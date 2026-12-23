import { describe, expect, it } from 'vitest';
import { classifyHbacEntry, holyricsBackgroundId, parseHolyricsExport, parseHolyricsOrder, sniffMedia, songsFromHolyrics, themeFromHolyrics } from '../src/holyrics';

describe('Holyrics', () => {
  it('classifica o .hbac sem extrair executáveis nem Bíblias', () => {
    expect(classifyHbacEntry('files/ffmpeg.exe')).toBe('ignorar-executavel');
    expect(classifyHbacEntry('files/1e26/001.tmp')).toBe('ignorar-executavel');
    expect(classifyHbacEntry('files/Bible LG/ARC.bib')).toBe('ignorar-biblia-direitos-autorais');
    expect(classifyHbacEntry('files/videos/VIDEO04.mp4')).toBe('video-fundo');
    expect(classifyHbacEntry('files/my-images/1547495238720.arquivo')).toBe('imagem-usuario');
    expect(classifyHbacEntry('files/themes.hly')).toBe('criptografado');
    expect(classifyHbacEntry('files/media/video/04 - Noite de Paz.mp4')).toBe('midia-video');
    expect(classifyHbacEntry('files/media/image/1.1. Louvor.jpg')).toBe('midia-imagem');
    expect(classifyHbacEntry('files/media/file/Casa de Paz.pptx')).toBe('midia-apresentacao');
    expect(classifyHbacEntry('files/media/file/x.pdf')).toBe('midia-pdf');
    expect(classifyHbacEntry('files/media/file/setup.exe')).toBe('ignorar-executavel');
  });
  it('acha o id do fundo e o tipo real do arquivo', () => {
    expect(holyricsBackgroundId('files/cache-theme-bg/b-VIDEO04')).toBe('VIDEO04');
    expect(holyricsBackgroundId('files/cache-theme-bg/b-ImageHL_v21547495238720')).toBe('1547495238720');
    expect(holyricsBackgroundId('files/my-images/1547495238720.arquivo')).toBe('1547495238720');
    expect(sniffMedia(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('image/jpeg');
    expect(sniffMedia(new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0, 0, 0, 0]))).toBe('video/mp4');
    expect(sniffMedia(new Uint8Array([0x4d, 0x5a, 0x90, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull(); // .exe
  });
  it('converte músicas com ordem, tom e pasta', () => {
    const exp = parseHolyricsExport({ songs: [
      { id: 1611686353330, title: 'Grande é o Senhor', artist: 'Adhemar', key: 'G', bpm: 76, order: '1,2,3,2', groups: [{ name: 'Louvor' }],
        slides: [{ text: 'Verso 1', slide_description: 'Verso' }, { text: 'Refrão' , slide_description: 'Refrão' }, { text: 'Verso 2' }] },
      { title: 'Arquivada', archived: true, slides: [{ text: 'x' }] },
      { title: 'Sem letra', slides: [] },
    ], themes: [] });
    const songs = songsFromHolyrics(exp);
    expect(songs).toHaveLength(1);
    expect(songs[0]).toMatchObject({ id: 'hly_1611686353330', ibm_key: 'G', bpm: 76, folder: 'Louvor', arrangement: [0, 1, 2, 1] });
    expect(songs[0].lyrics_slides[2].label).toBe('Parte 3');
    expect(parseHolyricsOrder('1,2,3', 3)).toEqual([]);
  });
  it('converte tema com margens, contorno e fundo do .hbac', () => {
    const th = themeFromHolyrics({ id: 9, name: 'Culto', font: { name: 'Montserrat', size: 10, bold: true, color: 'FFFF00' },
      align: { vertical: 'bottom', margin: { top: 5, bottom: 10, left: 5, right: 5 } }, effect: { outline_weight: 50, outline_color: '000000' },
      background: { type: 'video', id: 'VIDEO04', opacity: 70 } }, (id) => (id === 'VIDEO04' ? 'blob:video' : undefined));
    expect(th).toMatchObject({ id: 'hly_th_9', font_size: 108, text_color: '#ffff00', alignment: 'bottom', bg_media_url: 'blob:video' });
    expect(th.style).toMatchObject({ weight: 700, outline_width: 6, google_font: 'Montserrat', bg_dim: 0.3, margin: { top: 54, bottom: 108, left: 96, right: 96 } });
  });
});

describe('arquivo mesclado (Holyrics + Jardel + Deezer)', () => {
  it('lê versões, capa e artista do campo ibm e valida o que chega', () => {
    const [s] = songsFromHolyrics(parseHolyricsExport({ songs: [{
      id: 7, title: 'Graça', slides: [{ text: 'Amor maior se revelou' }], key: 'C',
      ibm: { cover_url: 'https://x/c.jpg', artist: 'Davi Silva', deezer_id: '123', versions: [
        { name: 'Jardel', key: 'C', chords_key: 'C', chords_text: 'C  F\nAmor maior', bpm: 70 },
        { name: 'Original (Deezer)', key: 'Zz', duration_sec: 245, refs: { audio: 'https://deezer.com/track/123', video: 'javascript:x' } },
      ] },
    }] }));
    expect(s.versions!.map((v) => v.name)).toEqual(['Jardel', 'Original (Deezer)']);
    expect(s.versions![1].key).toBe('C');
    expect(s.versions![1].refs).toEqual({ audio: 'https://deezer.com/track/123' });
    expect(s.chords_text).toBe('C  F\nAmor maior');
    expect(s.bpm).toBe(70);
    expect(s.cover_url).toBe('https://x/c.jpg');
    expect(s.artist).toBe('Davi Silva');
    expect(s.lyrics_slides[0].text).toBe('Amor maior se revelou');
  });
});
