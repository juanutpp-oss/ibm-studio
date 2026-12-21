/** Como abrir links externos. O app instalado troca por "abrir no navegador do sistema". */
let opener: (url: string) => void | Promise<void> = (url) => { window.open(url, '_blank', 'noopener'); };

export function setExternalOpener(fn: (url: string) => void | Promise<void>) { opener = fn; }

/** Só abre esquemas seguros (http, https, mailto, tel); bloqueia javascript: e afins vindos do banco. */
export function safeExternalUrl(url: string): string | null {
  try {
    const u = new URL(url.trim());
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(u.protocol) ? u.href : null;
  } catch { return null; }
}

export function openExternal(url: string) {
  if (url.startsWith('data:')) { // anexo guardado no aparelho (modo demonstração): baixa o arquivo
    if (!/^data:(application\/pdf|image\/(png|jpe?g|webp|gif)|text\/plain)[;,]/i.test(url)) return;
    const a = document.createElement('a');
    a.href = url; a.download = ''; a.click();
    return;
  }
  const safe = safeExternalUrl(url);
  if (safe) void opener(safe);
}
