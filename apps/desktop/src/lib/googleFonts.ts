// Fontes do Google Fonts (grátis). Carregadas sob demanda no app e nas janelas do telão.
// A lista é só uma sugestão: qualquer família do fonts.google.com pode ser digitada.

export const GOOGLE_FONTS = [
  'Montserrat', 'Poppins', 'Roboto', 'Open Sans', 'Lato', 'Nunito', 'Raleway', 'Oswald', 'Bebas Neue', 'Anton',
  'Archivo Black', 'Barlow', 'Barlow Condensed', 'League Spartan', 'Lexend', 'Manrope', 'Outfit', 'Rubik', 'Work Sans',
  'DM Sans', 'Fira Sans', 'Kanit', 'Teko', 'Josefin Sans', 'Quicksand', 'Comfortaa', 'Ubuntu', 'PT Sans', 'Noto Sans',
  'Playfair Display', 'Merriweather', 'Lora', 'Cinzel', 'Bitter', 'Abril Fatface', 'Alfa Slab One', 'Righteous',
  'Pacifico', 'Dancing Script', 'Great Vibes',
];

const loaded = new Map<string, Promise<boolean>>();

/** Valor de font-family para uma fonte do Google. */
export const googleFontFamily = (name: string) => `'${name.replace(/'/g, '')}', sans-serif`;

/**
 * Carrega a fonte do Google Fonts nesta janela (pesos 400–900 e itálico, se existirem).
 * Se a família não tiver esses pesos, tenta só a versão normal. Devolve false se não achou.
 */
export function ensureGoogleFont(name: string): Promise<boolean> {
  const fam = name.trim();
  if (!fam) return Promise.resolve(false);
  const cached = loaded.get(fam);
  if (cached) return cached;
  const enc = encodeURIComponent(fam).replace(/%20/g, '+');
  const tryUrl = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) return false;
    const css = await r.text();
    const tag = document.createElement('style');
    tag.dataset.googleFont = fam;
    tag.textContent = css;
    document.head.appendChild(tag);
    return true;
  };
  const p = (async () => {
    try {
      return (await tryUrl(`https://fonts.googleapis.com/css2?family=${enc}:ital,wght@0,400;0,700;0,900;1,400;1,700&display=swap`))
        || (await tryUrl(`https://fonts.googleapis.com/css2?family=${enc}:wght@400;700&display=swap`))
        || (await tryUrl(`https://fonts.googleapis.com/css2?family=${enc}&display=swap`));
    } catch { return false; }
  })();
  loaded.set(fam, p);
  void p.then((ok) => { if (!ok) loaded.delete(fam); });
  return p;
}
