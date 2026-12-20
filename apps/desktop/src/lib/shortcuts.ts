/**
 * Regras comuns dos atalhos de teclado do operador (v0.13):
 *  - não dispara digitando em campos;
 *  - Espaço/Enter com um botão focado = só o botão (não executa o atalho também);
 *  - tecla segurada (repetição) não dispara de novo;
 *  - com Ctrl/Alt/⌘ não dispara (Ctrl+F, Ctrl+R etc. não viram "Congelar"/"Recarregar").
 */
export function shortcutOk(e: KeyboardEvent, opts: { allowRepeat?: boolean } = {}): boolean {
  const t = e.target as HTMLElement | null;
  if (t?.closest?.('input,textarea,select,[contenteditable="true"]')) return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.repeat && !opts.allowRepeat) return false;
  if ((e.key === ' ' || e.key === 'Enter') && t?.closest?.('button,a,[role="button"],[role="tab"],[role="radio"]')) return false;
  return true;
}
