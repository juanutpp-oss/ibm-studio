import { useMemo } from 'react';
import { computeAccess, type AccessProfile } from '@ibm/core';
import { currentUser, useStudio } from '@ibm/data';

/** Perfil de acesso da pessoa logada (áreas, liderança, módulos). */
export function useAccess(): AccessProfile {
  const user = useStudio(currentUser);
  const positions = useStudio((s) => s.positions);
  return useMemo(() => computeAccess(user, positions), [user, positions]);
}
