import { useRef, useState } from 'react';
import { Copy, ImagePlus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { SEED_THEMES, uid, type ProjectionTheme, type ThemeStyle } from '@ibm/core';
import { useStudio } from '@ibm/data';
import { Button, Dialog, Field, Input, SectionTitle, Select, Slider, cn } from '@ibm/ui';
import { Stage } from './Stage';
import { useProjection, type ProjectionState } from './state';

export const THEME_FONTS: { label: string; value: string }[] = [
  { label: 'Inter', value: "'Inter Variable', Inter, sans-serif" },
  { label: 'Montserrat', value: "'Montserrat Variable', sans-serif" },
  { label: 'Oswald (condensada)', value: "'Oswald Variable', sans-serif" },
  { label: 'Bebas Neue (títulos)', value: "'Bebas Neue', sans-serif" },
  { label: 'Playfair Display (serifa)', value: "'Playfair Display Variable', serif" },
  { label: 'Arial', value: 'Arial, sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
];

/** Temas do telão; na nuvem vazia, mostra o padrão (salvar cria o registro). */
function useMainThemes(): ProjectionTheme[] {
  const themes = useStudio((s) => s.themes);
  const main = themes.filter((t) => t.layout_type === 'main');
  return main.length ? main : SEED_THEMES.filter((t) => t.layout_type === 'main');
}

export type ThemeUse = 'lyric' | 'bible';
const KEY: Record<ThemeUse, string> = { lyric: 'ibm.theme.lyric', bible: 'ibm.theme.bible' };

/** Tema escolhido neste computador para músicas / Bíblia (padrão: o primeiro tema do telão). */
export function useActiveTheme(use: ThemeUse): [ProjectionTheme | undefined, (id: string) => void] {
  const [id, setId] = useState(() => localStorage.getItem(KEY[use]) ?? '');
  const main = useMainThemes();
  const theme = main.find((t) => t.id === id) ?? main[0];
  return [theme, (v) => { localStorage.setItem(KEY[use], v); setId(v); }];
}

const blank = (): ProjectionTheme => ({
  id: uid('th'), name: 'Novo tema', font_family: THEME_FONTS[0].value, font_size: 64, text_color: '#ffffff', bg_color: '#0b1d3a',
  alignment: 'center', layout_type: 'main', style: { weight: 700, shadow: true, text_align: 'center', line_height: 1.25, ref_scale: 0.55, bg_dim: 0.35 },
});

/** Painel "Temas" da Projeção. */
export function ThemesPanel({ lyricTheme, bibleTheme, setLyric, setBible }: {
  lyricTheme?: ProjectionTheme; bibleTheme?: ProjectionTheme; setLyric: (id: string) => void; setBible: (id: string) => void;
}) {
  const themes = useMainThemes();
  const remove = useStudio((s) => s.remove);
  const upsert = useStudio((s) => s.upsert);
  const [editing, setEditing] = useState<ProjectionTheme | null>(null);

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <SectionTitle>Tema em uso</SectionTitle>
        <label className="block text-[11px] text-muted">Músicas
          <Select value={lyricTheme?.id ?? ''} onChange={(e) => setLyric(e.target.value)} className="mt-0.5 w-full" aria-label="Tema das músicas">
            {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </label>
        <label className="block text-[11px] text-muted">Bíblia
          <Select value={bibleTheme?.id ?? ''} onChange={(e) => setBible(e.target.value)} className="mt-0.5 w-full" aria-label="Tema da Bíblia">
            {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </label>
        <p className="text-[10px] text-muted">A escolha vale para este computador. O fundo manual (aba Mídias) tem prioridade sobre o fundo do tema.</p>
      </div>
      <SectionTitle right={<Button size="sm" onClick={() => setEditing(blank())}><Plus size={12} /> Novo tema</Button>}>Meus temas</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        {themes.map((t) => (
          <div key={t.id} className={cn('overflow-hidden rounded-lg border', t.id === lyricTheme?.id || t.id === bibleTheme?.id ? 'border-accent' : 'border-line')}>
            <ThemePreview theme={t} className="aspect-video w-full" />
            <div className="flex items-center gap-1 px-1.5 py-1">
              <span className="flex-1 truncate text-[11px]">{t.name}</span>
              <button title="Editar" className="text-muted hover:text-fg" onClick={() => setEditing(t)}><Pencil size={12} /></button>
              <button title="Duplicar" className="text-muted hover:text-fg" onClick={() => upsert('themes', { ...t, id: uid('th'), name: `${t.name} (cópia)` })}><Copy size={12} /></button>
              {themes.length > 1 && <button title="Excluir" className="text-muted hover:text-danger" onClick={() => { if (confirm(`Excluir o tema "${t.name}"?`)) remove('themes', t.id); }}><Trash2 size={12} /></button>}
            </div>
          </div>
        ))}
      </div>
      {editing && <ThemeEditor theme={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

const SAMPLE: ProjectionState = {
  background: null, media: null, text: { text: 'Tu és fiel, Senhor\nTua graça nunca falha', label: 'Refrão', kind: 'lyric', footer: 'Tu És Fiel — Exemplo' }, nextText: null,
  logo: false, alert: null, countdownTo: null, blackout: false, stageTimer: null, stageMessage: null, theme: null, rev: 0,
};

export function ThemePreview({ theme, className, bible }: { theme: ProjectionTheme; className?: string; bible?: boolean }) {
  const state: ProjectionState = bible
    ? { ...SAMPLE, theme, text: { text: 'Porque Deus amou o mundo de tal maneira…', reference: 'João 3:16 (TB)', kind: 'bible' } }
    : { ...SAMPLE, theme };
  return <Stage kind="main" state={state} className={className} preview />;
}

async function imageToDataUrl(file: File, max = 1600): Promise<string> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

function ThemeEditor({ theme, onClose }: { theme: ProjectionTheme; onClose: () => void }) {
  const upsert = useStudio((s) => s.upsert);
  const live = useProjection();
  const [t, setT] = useState<ProjectionTheme>(theme);
  const fileRef = useRef<HTMLInputElement>(null);
  const st = t.style ?? {};
  const set = (p: Partial<ProjectionTheme>) => setT((x) => ({ ...x, ...p }));
  const setS = (p: Partial<ThemeStyle>) => setT((x) => ({ ...x, style: { ...(x.style ?? {}), ...p } }));
  const save = () => {
    upsert('themes', { ...t, name: t.name.trim() || 'Tema' });
    if (live.theme?.id === t.id) live.update({ theme: t }); // atualiza o telão se o tema estiver no ar
    onClose();
  };

  return (
    <Dialog open onClose={onClose} title={theme.name === 'Novo tema' ? 'Novo tema' : `Editar tema · ${theme.name}`} className="max-w-4xl"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save}>Salvar tema</Button></>}>
      <div className="grid gap-4 md:grid-cols-[1fr_320px]">
        <div className="space-y-2">
          <ThemePreview theme={t} className="aspect-video w-full rounded-lg" />
          <ThemePreview theme={t} bible className="aspect-video w-full rounded-lg" />
        </div>
        <div className="space-y-2.5 text-sm">
          <Field label="Nome"><Input value={t.name} onChange={(e) => set({ name: e.target.value })} maxLength={40} /></Field>
          <Field label="Fonte">
            <Select value={t.font_family} onChange={(e) => set({ font_family: e.target.value })} className="w-full">
              {THEME_FONTS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </Select>
          </Field>
          <Slider label="Tamanho do texto" value={t.font_size} min={32} max={120} onChange={(v) => set({ font_size: v })} />
          <Slider label="Peso (negrito)" value={st.weight ?? 700} min={300} max={900} step={100} onChange={(v) => setS({ weight: v })} />
          <Slider label="Espaço entre linhas" value={st.line_height ?? 1.25} min={1} max={1.8} step={0.05} onChange={(v) => setS({ line_height: v })} format={(v) => v.toFixed(2)} />
          <div className="grid grid-cols-2 gap-2">
            <Field label="Cor do texto"><input type="color" value={t.text_color} onChange={(e) => set({ text_color: e.target.value })} className="h-8 w-full rounded border border-line bg-bg" /></Field>
            <Field label="Cor de fundo"><input type="color" value={t.bg_color === 'transparent' ? '#000000' : t.bg_color} onChange={(e) => set({ bg_color: e.target.value })} className="h-8 w-full rounded border border-line bg-bg" /></Field>
          </div>
          <Field label="Imagem de fundo">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) set({ bg_media_url: await imageToDataUrl(f) }); e.target.value = ''; }} />
            <div className="flex gap-1.5">
              <Button size="sm" onClick={() => fileRef.current?.click()}><ImagePlus size={13} /> {t.bg_media_url ? 'Trocar' : 'Escolher'}</Button>
              {t.bg_media_url && <Button size="sm" variant="ghost" onClick={() => set({ bg_media_url: undefined })}><X size={13} /> Tirar</Button>}
            </div>
          </Field>
          {t.bg_media_url && <Slider label="Escurecer imagem" value={Math.round((st.bg_dim ?? 0) * 100)} min={0} max={80} onChange={(v) => setS({ bg_dim: v / 100 })} format={(v) => `${v}%`} />}
          <div className="grid grid-cols-2 gap-2">
            <Field label="Posição">
              <Select value={t.alignment} onChange={(e) => set({ alignment: e.target.value as ProjectionTheme['alignment'] })} className="w-full">
                <option value="top">Em cima</option><option value="center">No meio</option><option value="bottom">Embaixo</option>
              </Select>
            </Field>
            <Field label="Alinhamento">
              <Select value={st.text_align ?? 'center'} onChange={(e) => setS({ text_align: e.target.value as ThemeStyle['text_align'] })} className="w-full">
                <option value="left">Esquerda</option><option value="center">Centro</option><option value="right">Direita</option>
              </Select>
            </Field>
          </div>
          <Slider label="Tamanho da referência (Bíblia)" value={Math.round((st.ref_scale ?? 0.55) * 100)} min={30} max={100} onChange={(v) => setS({ ref_scale: v / 100 })} format={(v) => `${v}%`} />
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!st.uppercase} onChange={(e) => setS({ uppercase: e.target.checked })} /> TUDO EM MAIÚSCULAS</label>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={st.shadow !== false} onChange={(e) => setS({ shadow: e.target.checked })} /> Sombra no texto</label>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!st.footer} onChange={(e) => setS({ footer: e.target.checked })} /> Rodapé com título e artista (músicas)</label>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!st.box} onChange={(e) => setS({ box: e.target.checked ? 'rgba(0,0,0,.45)' : undefined })} /> Caixa escura atrás do texto</label>
        </div>
      </div>
    </Dialog>
  );
}
