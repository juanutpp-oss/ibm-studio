import { describe, expect, it } from 'vitest';
import { commentOf, lyricLines, stripComments } from '../src/comments';
import { docxXmlToText, findSimilarSongs, parseCifra, parseOrder, slidesToText, spansToText, textToSlides } from '../src/cifra';
import type { Song } from '../src/types';

const CIFRA = `Grande É o Senhor
Ministério Exemplo

Tom: G
BPM: 72

[Intro] G  D/F#  Em  C

[Primeira Parte]
G            D/F#
  Grande é o Senhor
Em          C
  E mui digno de louvor
G              D/F#
  Na cidade do nosso Deus
Em        C
  Seu santo monte

[Refrão]
C       D        G
  Grande é o Senhor (2x)

[Segunda Parte]
G          D
  Outra estrofe aqui
Em          C
  Com mais palavras

[Refrão]

[Final] G  D  C  G
`;

describe('motor de cifras', () => {
  it('lê título, artista, tom, BPM, slides e a ordem com repetições', () => {
    const d = parseCifra('arquivo.pdf', CIFRA);
    expect(d).toMatchObject({ title: 'Grande É o Senhor', artist: 'Ministério Exemplo', writtenKey: 'G', bpm: 72 });
    expect(d.slides.map((s) => s.label)).toEqual(['Verso 1', 'Refrão', 'Verso 2']);
    expect(d.slides[0].text.split('\n')).toHaveLength(4);
    expect(d.slides[1].text).toBe('Grande é o Senhor');
    // Verso1, Refrão ×2, Verso2, Refrão (chamado de novo sem letra) ×1
    expect(d.arrangement).toEqual([0, 1, 1, 2, 1]);
    expect(d.chords).toContain('D/F#');
    expect(d.chords).not.toContain('Ministério Exemplo');
    expect(d.warnings).toEqual([]);
  });

  it('acordes inline [C], "A E" como letra e tom detectado pelo 1º acorde', () => {
    const d = parseCifra('Teu Nome - Fulano.docx', '[D]Teu nome é [A]santo\nA E o céu proclama\n\n[Bm]Aleluia [G]amém');
    expect(d.title).toBe('Teu Nome');
    expect(d.artist).toBe('Fulano');
    expect(d.writtenKey).toBe('D');
    expect(d.slides.map((s) => s.text)).toEqual(['Teu nome é santo\nA E o céu proclama', 'Aleluia amém']);
  });

  it('estrofe longa vira slides equilibrados e texto repetido reaproveita o slide', () => {
    const lyr = ['um dois três', 'quatro cinco', 'seis sete', 'oito nove', 'dez onze'].join('\n');
    const d = parseCifra('x.txt', `Tom: C\n\nC  G\n${lyr}\n\n${lyr}`, 4);
    expect(d.slides).toHaveLength(2); // 5 linhas → 3 + 2, e a 2ª estrofe igual não duplica
    expect(d.arrangement).toEqual([0, 1, 0, 1]);
  });

  it('PDF: alinha acordes sobre a letra e separa estrofes pelo espaço vertical', () => {
    const cw = 6, row = (y: number, x: number, t: string) => ({ page: 1, x, y, w: t.length * cw, h: 10, text: t });
    const { text } = spansToText([
      row(10, 40, 'G'), row(10, 100, 'D'),
      row(22, 40, 'Grande é o Senhor'),
      row(60, 40, 'Em'),
      row(72, 40, 'E mui digno'),
    ]);
    const lines = text.split('\n');
    expect(lines[0]).toBe('G         D');
    expect(lines[1]).toBe('Grande é o Senhor');
    expect(lines[2]).toBe('');
    expect(lines[3]).toBe('Em');
  });

  it('DOCX: parágrafos, tabulação e entidades', () => {
    const xml = '<w:body><w:p><w:r><w:t>G</w:t></w:r><w:r><w:tab/><w:t>D</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Grande &amp; forte</w:t></w:r></w:p></w:body>';
    expect(docxXmlToText(xml)).toBe('G    D\nGrande & forte');
  });

  it('acha música parecida por título ou letra', () => {
    const song = (id: string, title: string, lyric: string): Song => ({ id, title, artist: 'X', original_key: 'C', ibm_key: 'C', bpm: 0, time_signature: '4/4', chords_text: '', lyrics_slides: [{ label: 'V', text: lyric }] });
    const d = parseCifra('a.pdf', CIFRA);
    const songs = [
      song('s1', 'Grande é o Senhor (Ao Vivo)', 'outra coisa'),
      song('s2', 'Nome diferente', 'Grande é o Senhor e mui digno de louvor na cidade do nosso Deus seu santo monte'),
      song('s3', 'Aleluia', 'nada a ver com nada daqui mesmo'),
    ];
    const m = findSimilarSongs(d, songs);
    expect(m.map((x) => x.song.id)).toEqual(expect.arrayContaining(['s1', 's2']));
    expect(m.some((x) => x.song.id === 's3')).toBe(false);
  });

  it('ordem e slides em texto vão e voltam', () => {
    const s = [{ label: 'Verso', text: 'a\nb' }, { label: 'Refrão', text: 'c' }];
    expect(textToSlides(slidesToText(s))).toEqual(s);
    expect(parseOrder('1 2 2 9 x 1', 2)).toEqual([0, 1, 1, 0]);
  });
});

describe('modelos da igreja', () => {
  it('título na linha da intro, capo, compassos "|F#m | D |" e vozes "Bar >"', () => {
    const txt = [
      'A BENÇÃO - Intro: | F#m7 | D7M | A | E | (capo na 1ª casa) https://youtu.be/x',
      '______________________________',
      'A                 D/F#       A/E             E       Fº     F#m7',
      '____Que o Senhor te abençoe      e faça brilhar seu rosto em ti',
      '|F#m | D | A | E | Amém, amém, amém ! |F#m | D | A | E |Amém, amém, amém!',
      'A                 D/F#       A/E             E       Fº     F#m7',
      '____Que o Senhor te abençoe      e faça brilhar seu rosto em ti',
      '|F#m | D | A | E | Amém, amém, amém ! |F#m | D | A | E |Amém, amém, amém!',
      '            F#m                 D            A/C#           E',
      'Bar      > Que a bênção se derrame até mil gerações',
      'Sop      > Que a bênção se derrame até mil gerações',
      '    • Banda crescente até entrar em apoteose no refrão',
      'Ministério de Música – Igreja X – (22) 99999 9999 – fulano@gmail.com',
    ].join('\n');
    const d = parseCifra('A BENÇÃO - A.pdf', txt);
    expect(d.title).toBe('A Benção');
    expect(d.writtenKey).toBe('A');
    expect(d.capo).toBe(1);
    expect(d.slides.map((s) => s.text)).toEqual(['Que o Senhor te abençoe e faça brilhar seu rosto em ti', 'Amém, amém, amém! Amém, amém, amém!', 'Que a bênção se derrame até mil gerações\n// Banda crescente até entrar em apoteose no refrão']);
    expect(stripComments(d.slides[2].text)).toBe('Que a bênção se derrame até mil gerações');
    expect(d.slides[1].label).toBe('Refrão');
    expect(d.arrangement).toEqual([0, 1, 0, 1, 2]);
    expect(d.chords).not.toMatch(/gmail|youtu/);
  });

  it('hino com estrofes intercaladas "1A - ..." e refrão no fim', () => {
    const txt = [
      '154 FIRME NAS PROMESSAS', 'Intro:  Base do refrão', '',
      '             A', '1A  -  Firme nas promessas do meu Salvador,', '2A  -  Firme nas promessas, sempre vejo assim', '',
      '            D        A     E', '1B  -  Cantarei louvores ao meu Criador.', '2B  -  Purificação   no  sangue   para mim;', '', '',
      ' A          D           E                   E/G#               A               E7(4/9)', 'Firme, firme, firme nas promessas de Jesus, meu Mestre.',
      'A    A/C#      D   Bm7            A/E     A                      E7              A', ' F i r m e ,  firme______,    sim  firme nas promessas de Jesus.',
    ].join('\n');
    const d = parseCifra('154 CC - Firme nas Promessas.docx', txt);
    expect(d.title).toBe('Firme nas Promessas');
    expect(d.artist).toBe('Cantor Cristão 154');
    expect(d.writtenKey).toBe('A');
    expect(d.slides.map((s) => s.label)).toEqual(['Refrão', 'Estrofe 1', 'Estrofe 2']);
    expect(d.slides[0].text).toBe('Firme, firme, firme nas promessas de Jesus, meu Mestre.\nFirme, firme, sim firme nas promessas de Jesus.');
    expect(d.slides[1].text).toBe('Firme nas promessas do meu Salvador,\nCantarei louvores ao meu Criador.');
    expect(d.arrangement).toEqual([1, 0, 2, 0]);
  });

  it('acordes com espaço perdido no PDF e tom pelo campo harmônico', () => {
    const d = parseCifra('x.pdf', 'Louvor\n\nA 9   A7M        Dm/A     A 7M\nGrande é o Senhor e mui digno\nC #m/B   B m 7  E7(4/9)  A\nNa cidade do nosso Deus');
    expect(d.slides[0].text).toBe('Grande é o Senhor e mui digno\nNa cidade do nosso Deus');
    expect(d.writtenKey).toBe('A');
  });
});

describe('títulos', () => {
  it('letras espaçadas no título e tom depois de "_" no nome do arquivo', () => {
    const d = parseCifra('A Ele a glória - Min. Diante do Trono _ Em.docx', 'A  E L E  A   G L Ó R I A\n\nEm      C\nPorque dele e por Ele');
    expect(d.title).toBe('A Ele a Glória');
    expect(d.artist).toBe('Min. Diante do Trono');
    expect(d.writtenKey).toBe('Em');
  });
});

describe('comentários na letra', () => {
  it('"//", "--x--", texto depois de " // " e linhas de acordes ficam só para a equipe', () => {
    const t = '// Só voz e violão\nC        G/B\nGrande é o Senhor // segura o tempo\n--Banda entra--\nE mui digno de louvor\nveja https://exemplo.org';
    expect(stripComments(t)).toBe('Grande é o Senhor\nE mui digno de louvor\nveja https://exemplo.org');
    expect(lyricLines(t).filter((l) => l.comment).map((l) => l.text)).toEqual(['Só voz e violão', 'C        G/B', 'segura o tempo', 'Banda entra']);
    expect(commentOf('A casa é Tua')).toBeNull();
    expect(commentOf('//Refrão 2x//')).toBe('Refrão 2x');
  });
});
