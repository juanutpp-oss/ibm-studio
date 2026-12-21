import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { ALL_KEYS, uid, type LyricSlide, type Song } from '@ibm/core';
import { studioStore, useStudio } from '@ibm/data';
import { Button, Dialog, Field, Input, Select, Textarea } from './primitives';
import { deleteSongConfirm } from './Repertoire';

/** Converte letra corrida em slides: blocos separados por linha em branco; "[Refrão]" vira rótulo. */
export function lyricsToSlides(text: string): LyricSlide[] {
  const blocks = text.replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  let verse = 0;
  return blocks.map((b) => {
    const lines = b.split('\n');
    const m = /^\[(.+)\]$/.exec(lines[0].trim());
    if (m) return { label: m[1], text: lines.slice(1).join('\n') };
    verse++;
    return { label: `Parte ${verse}`, text: b };
  });
}
export function slidesToLyrics(slides: LyricSlide[]): string {
  return slides.map((s) => `[${s.label}]\n${s.text}`).join('\n\n');
}

export function SongEditor({ song, onClose }: { song?: Song; onClose: () => void }) {
  const s = useStudio((x) => x);
  const [d, setD] = useState<Song>(song ?? {
    id: uid('song'), title: '', artist: '', original_key: 'C', ibm_key: 'C', bpm: 72, time_signature: '4/4', lyrics_slides: [], chords_text: '',
  });
  const [lyrics, setLyrics] = useState(slidesToLyrics(d.lyrics_slides));
  const set = (p: Partial<Song>) => setD((x) => ({ ...x, ...p }));
  const save = () => { s.upsert('songs', { ...d, lyrics_slides: lyricsToSlides(lyrics) }); onClose(); };
  return (
    <Dialog open onClose={onClose} title={song ? 'Editar música' : 'Nova música'} className="max-w-3xl"
      footer={<>
        {song && <Button variant="danger" className="mr-auto" onClick={() => { if (deleteSongConfirm(song)) onClose(); }}><Trash2 size={14} /> Excluir</Button>}
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="primary" disabled={!d.title.trim()} onClick={save}>Salvar</Button>
      </>}>
      <div className="grid grid-cols-4 gap-3">
        <Field label="Título" className="col-span-2"><Input value={d.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label="Artista" className="col-span-2"><Input value={d.artist} onChange={(e) => set({ artist: e.target.value })} /></Field>
        <Field label="Tom original"><Select value={d.original_key} onChange={(e) => set({ original_key: e.target.value })}>{ALL_KEYS.flatMap((k) => [k, k + 'm']).map((k) => <option key={k}>{k}</option>)}</Select></Field>
        <Field label="Tom da IBM"><Select value={d.ibm_key} onChange={(e) => set({ ibm_key: e.target.value })}>{ALL_KEYS.flatMap((k) => [k, k + 'm']).map((k) => <option key={k}>{k}</option>)}</Select></Field>
        <Field label="BPM"><Input type="number" value={d.bpm} onChange={(e) => set({ bpm: +e.target.value })} /></Field>
        <Field label="Compasso"><Select value={d.time_signature} onChange={(e) => set({ time_signature: e.target.value })}>{['4/4', '3/4', '6/8', '2/4', '12/8'].map((k) => <option key={k}>{k}</option>)}</Select></Field>
        <Field label="YouTube" className="col-span-2"><Input value={d.youtube_url ?? ''} onChange={(e) => set({ youtube_url: e.target.value })} /></Field>
        <Field label="Spotify" className="col-span-2"><Input value={d.spotify_url ?? ''} onChange={(e) => set({ spotify_url: e.target.value })} /></Field>
        <Field label="Cena de luz padrão" className="col-span-4">
          <Select value={d.default_light_scene_id ?? ''} onChange={(e) => set({ default_light_scene_id: e.target.value || undefined })}>
            <option value="">— Nenhuma —</option>{s.scenes.map((sc) => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
          </Select>
        </Field>
        <Field label="Letra (linha em branco separa slides; use [Refrão] para rotular)" className="col-span-2">
          <Textarea rows={14} value={lyrics} onChange={(e) => setLyrics(e.target.value)} className="font-mono text-xs" />
        </Field>
        <Field label="Cifra (acordes acima da letra ou [C] inline)" className="col-span-2">
          <Textarea rows={14} value={d.chords_text} onChange={(e) => set({ chords_text: e.target.value })} className="font-mono text-xs" />
        </Field>
      </div>
    </Dialog>
  );
}
