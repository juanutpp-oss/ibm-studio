/** Como abrir links externos. O app instalado troca por "abrir no navegador do sistema". */
let opener: (url: string) => void | Promise<void> = (url) => { window.open(url, '_blank', 'noopener'); };

export function setExternalOpener(fn: (url: string) => void | Promise<void>) { opener = fn; }

export function openExternal(url: string) {
  if (url.startsWith('data:')) { // anexo guardado no aparelho (modo demonstração): baixa o arquivo
    const a = document.createElement('a');
    a.href = url; a.download = ''; a.click();
    return;
  }
  void opener(url);
}
