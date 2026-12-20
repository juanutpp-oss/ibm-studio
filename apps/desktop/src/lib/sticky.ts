import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';

// Estado que sobrevive à troca de módulo (o componente desmonta, o valor fica na memória até fechar o app).
const mem = new Map<string, unknown>();

export function useSticky<T>(key: string, init: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [v, setV] = useState<T>(() => (mem.has(key) ? (mem.get(key) as T) : typeof init === 'function' ? (init as () => T)() : init));
  const set = useCallback<Dispatch<SetStateAction<T>>>((n) => setV((prev) => {
    const next = typeof n === 'function' ? (n as (p: T) => T)(prev) : n;
    mem.set(key, next);
    return next;
  }), [key]);
  return [v, set];
}
