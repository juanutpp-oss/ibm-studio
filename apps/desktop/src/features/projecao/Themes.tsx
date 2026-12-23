import { useRef, useState } from 'react';
import { MediaLibraryGrid } from './MediaLibraryGrid';
import { mediaRef } from './mediaLibrary';
import { Copy, ImagePlus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { SEED_THEMES, uid, type ProjectionTheme, type ThemeStyle } from '@ibm/core';
import { useStudio } from '@ibm/data';
import { Button, Dialog, Field, Input, SectionTitle, Select, Slider, cn } from '@ibm/ui';
import { Stage } from './Stage';
import { useProjection, type ProjectionState } from './state';
import { GOOGLE_FONTS, ensureGoogleFont, googleFontFamily } from '../../lib/googleFonts';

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
  background: null, media: null, text: { text: '--Refrão--\nTu és fiel, Senhor\nTua graça nunca falha', label: 'Refrão', kind: 'lyric', footer: 'Tu És Fiel — Exemplo' }, nextText: null,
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

  const [tab, setTab] = useState<'fonte' | 'efeito' | 'caixa' | 'margem' | 'comentario' | 'fundo'>('fonte');
  const m = st.margin ?? { top: 80, right: 140, bottom: 80, left: 140 };
  const color = (label: string, value: string, on: (v: string) => void) => (
    <Field label={label}><input type="color" value={value} onChange={(e) => on(e.target.value)} className="h-8 w-full rounded border border-line bg-bg" /></Field>
  );
  const fontOptions = [...THEME_FONTS, ...GOOGLE_FONTS.filter((g) => !THEME_FONTS.some((f) => f.value === googleFontFamily(g))).map((g) => ({ label: `${g} (Google Fonts)`, value: googleFontFamily(g) }))];
  const pickFont = (value: string) => {
    const g = GOOGLE_FONTS.find((x) => googleFontFamily(x) === value);
    if (g) void ensureGoogleFont(g);
    setT((x) => ({ ...x, font_family: value, style: { ...(x.style ?? {}), google_font: g } }));
  };
  const [custom, setCustom] = useState('');
  const [fontMsg, setFontMsg] = useState('');
  const applyCustom = async () => {
    const name = custom.trim(); if (!name) return;
    setFontMsg('Procurando no Google Fonts…');
    const ok = await ensureGoogleFont(name);
    if (!ok) { setFontMsg(`Não achei "${name}" no Google Fonts (confira o nome exato em fonts.google.com).`); return; }
    setT((x) => ({ ...x, font_family: googleFontFamily(name), style: { ...(x.style ?? {}), google_font: name } }));
    setFontMsg(`Fonte "${name}" aplicada.`);
  };
  const boxOn = !!st.box;
  const boxRgb = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(st.box ?? '') ?? ['', '0', '0', '0', '0.45'];
  const boxHex = '#' + [boxRgb[1], boxRgb[2], boxRgb[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
  const boxAlpha = Number(boxRgb[4] ?? 1);
  const setBox = (hex: string, alpha: number) => {
    const n = parseInt(hex.slice(1), 16);
    setS({ box: `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha.toFixed(2)})` });
  };

  return (
    <Dialog open onClose={onClose} title={theme.name === 'Novo tema' ? 'Novo tema' : `Editar tema · ${theme.name}`} className="max-w-5xl"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save}>Salvar tema</Button></>}>
      <div className="grid gap-4 md:grid-cols-[1fr_340px]">
        <div className="space-y-2">
          <ThemePreview theme={t} className="aspect-video w-full rounded-lg" />
          <ThemePreview theme={t} bible className="aspect-video w-full rounded-lg" />
        </div>
        <div className="space-y-3 text-sm">
          <Field label="Nome do tema"><Input value={t.name} onChange={(e) => set({ name: e.target.value })} maxLength={40} /></Field>
          <div className="flex flex-wrap gap-1">
            {([['fonte', 'Fonte'], ['efeito', 'Efeito'], ['caixa', 'Cor de fundo'], ['margem', 'Margem'], ['comentario', 'Comentário'], ['fundo', 'Plano de fundo']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={cn('rounded-md border px-2 py-1 text-xs', tab === k ? 'border-accent bg-accent/15 font-semibold' : 'border-line text-muted hover:text-fg')}>{l}</button>
            ))}
          </div>

          {tab === 'fonte' && (
            <div className="space-y-2.5">
              <Field label="Fonte">
                <Select value={t.font_family} onChange={(e) => pickFont(e.target.value)} className="w-full">
                  {!fontOptions.some((f) => f.value === t.font_family) && <option value={t.font_family}>{st.google_font ?? t.font_family}</option>}
                  {fontOptions.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                </Select>
              </Field>
              <Field label="Outra fonte do Google Fonts" hint="Digite o nome exato que aparece em fonts.google.com (grátis). Precisa de internet na primeira vez.">
                <div className="flex gap-1.5"><Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Ex.: Sora" onKeyDown={(e) => { if (e.key === 'Enter') void applyCustom(); }} /><Button size="sm" onClick={() => void applyCustom()}>Usar</Button></div>
              </Field>
              {fontMsg && <p className="text-[11px] text-muted">{fontMsg}</p>}
              <Slider label="Tamanho do texto" value={t.font_size} min={24} max={140} onChange={(v) => set({ font_size: v })} />
              <Slider label="Peso (negrito)" value={st.weight ?? 700} min={300} max={900} step={100} onChange={(v) => setS({ weight: v })} />
              <Slider label="Espaço entre linhas" value={st.line_height ?? 1.25} min={0.9} max={1.8} step={0.05} onChange={(v) => setS({ line_height: v })} format={(v) => v.toFixed(2)} />
              <Slider label="Espaço entre letras" value={st.letter_spacing ?? 0} min={-4} max={12} onChange={(v) => setS({ letter_spacing: v })} format={(v) => `${v}px`} />
              <div className="grid grid-cols-2 gap-2">
                {color('Cor do texto', t.text_color, (v) => set({ text_color: v }))}
                <Field label="Alinhamento">
                  <Select value={st.text_align ?? 'center'} onChange={(e) => setS({ text_align: e.target.value as ThemeStyle['text_align'] })} className="w-full">
                    <option value="left">Esquerda</option><option value="center">Centro</option><option value="right">Direita</option>
                  </Select>
                </Field>
                <Field label="Posição">
                  <Select value={t.alignment} onChange={(e) => set({ alignment: e.target.value as ProjectionTheme['alignment'] })} className="w-full">
                    <option value="top">Em cima</option><option value="center">No meio</option><option value="bottom">Embaixo</option>
                  </Select>
                </Field>
              </div>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!st.italic} onChange={(e) => setS({ italic: e.target.checked })} /> Itálico</label>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!st.uppercase} onChange={(e) => setS({ uppercase: e.target.checked })} /> TUDO EM MAIÚSCULAS</label>
              <Slider label="Tamanho da referência (Bíblia)" value={Math.round((st.ref_scale ?? 0.55) * 100)} min={30} max={100} onChange={(v) => setS({ ref_scale: v / 100 })} format={(v) => `${v}%`} />
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!st.footer} onChange={(e) => setS({ footer: e.target.checked })} /> Rodapé com título e artista (músicas)</label>
            </div>
          )}

          {tab === 'efeito' && (
            <div className="space-y-2.5">
              <Slider label="Contorno" value={st.outline_width ?? 0} min={0} max={12} onChange={(v) => setS({ outline_width: v })} format={(v) => (v ? `${v}px` : 'sem')} />
              {(st.outline_width ?? 0) > 0 && color('Cor do contorno', st.outline_color ?? '#000000', (v) => setS({ outline_color: v }))}
              <Slider label="Brilho" value={st.glow_size ?? 0} min={0} max={60} onChange={(v) => setS({ glow_size: v })} format={(v) => (v ? `${v}px` : 'sem')} />
              {(st.glow_size ?? 0) > 0 && color('Cor do brilho', st.glow_color ?? '#ffffff', (v) => setS({ glow_color: v }))}
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={st.shadow !== false} onChange={(e) => setS({ shadow: e.target.checked })} /> Sombra</label>
              {st.shadow !== false && (
                <>
                  {color('Cor da sombra', (st.shadow_color ?? '#000000').startsWith('#') ? (st.shadow_color ?? '#000000') : '#000000', (v) => setS({ shadow_color: v }))}
                  <Slider label="Desfoque da sombra" value={st.shadow_blur ?? 24} min={0} max={60} onChange={(v) => setS({ shadow_blur: v })} format={(v) => `${v}px`} />
                  <Slider label="Distância da sombra" value={st.shadow_offset ?? 4} min={0} max={20} onChange={(v) => setS({ shadow_offset: v })} format={(v) => `${v}px`} />
                </>
              )}
            </div>
          )}

          {tab === 'caixa' && (
            <div className="space-y-2.5">
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={boxOn} onChange={(e) => setS({ box: e.target.checked ? 'rgba(0,0,0,0.45)' : undefined })} /> Caixa atrás do texto</label>
              {boxOn && (
                <>
                  {color('Cor da caixa', boxHex, (v) => setBox(v, boxAlpha))}
                  <Slider label="Opacidade" value={Math.round(boxAlpha * 100)} min={5} max={100} onChange={(v) => setBox(boxHex, v / 100)} format={(v) => `${v}%`} />
                  <Slider label="Cantos arredondados" value={st.box_radius ?? 18} min={0} max={60} onChange={(v) => setS({ box_radius: v })} format={(v) => `${v}px`} />
                  <Slider label="Espaço interno" value={st.box_padding ?? 28} min={0} max={80} onChange={(v) => setS({ box_padding: v })} format={(v) => `${v}px`} />
                </>
              )}
            </div>
          )}

          {tab === 'margem' && (
            <div className="space-y-2.5">
              <p className="text-[11px] text-muted">Área onde o texto pode ficar (medidas num telão Full HD 1920×1080).</p>
              {(['top', 'bottom', 'left', 'right'] as const).map((k) => (
                <Slider key={k} label={{ top: 'Em cima', bottom: 'Embaixo', left: 'Esquerda', right: 'Direita' }[k]} value={m[k]} min={0} max={k === 'top' || k === 'bottom' ? 400 : 600}
                  onChange={(v) => setS({ margin: { ...m, [k]: v } })} format={(v) => `${v}px`} />
              ))}
              <Button size="sm" variant="ghost" onClick={() => setS({ margin: undefined })}>Voltar ao padrão</Button>
            </div>
          )}

          {tab === 'comentario' && (
            <div className="space-y-2.5">
              <p className="text-[11px] text-muted">Na letra, vira comentário: linha começando com <code>//</code>, texto depois de <code> // </code>, linha entre traços (<code>--Só voz--</code>) e linhas só de acordes.</p>
              {color('Cor do comentário', st.comment_color ?? '#facc15', (v) => setS({ comment_color: v }))}
              <Slider label="Tamanho" value={Math.round((st.comment_scale ?? 0.7) * 100)} min={40} max={100} onChange={(v) => setS({ comment_scale: v / 100 })} format={(v) => `${v}%`} />
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={st.comment_bold !== false} onChange={(e) => setS({ comment_bold: e.target.checked })} /> Negrito</label>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={st.comment_italic !== false} onChange={(e) => setS({ comment_italic: e.target.checked })} /> Itálico</label>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!st.comment_on_main} onChange={(e) => setS({ comment_on_main: e.target.checked })} /> Mostrar também no telão da igreja (padrão: só no retorno da equipe)</label>
            </div>
          )}

          {tab === 'fundo' && (
            <div className="space-y-2.5">
              {color('Cor de fundo', t.bg_color === 'transparent' ? '#000000' : t.bg_color, (v) => set({ bg_color: v }))}
              <Field label="Imagem de fundo">
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) set({ bg_media_url: await imageToDataUrl(f) }); e.target.value = ''; }} />
                <div className="flex gap-1.5">
                  <Button size="sm" onClick={() => fileRef.current?.click()}><ImagePlus size={13} /> {t.bg_media_url ? 'Trocar' : 'Escolher'}</Button>
                  {t.bg_media_url && <Button size="sm" variant="ghost" onClick={() => set({ bg_media_url: undefined })}><X size={13} /> Tirar</Button>}
                </div>
              </Field>
              <Field label="Ou um fundo deste computador (vídeo ou imagem)">
                <MediaLibraryGrid selected={t.bg_media_url} onPick={(m) => set({ bg_media_url: mediaRef(m) })} />
              </Field>
              {t.bg_media_url && <Slider label="Escurecer fundo" value={Math.round((st.bg_dim ?? 0) * 100)} min={0} max={80} onChange={(v) => setS({ bg_dim: v / 100 })} format={(v) => `${v}%`} />}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
