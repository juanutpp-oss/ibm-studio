import { useState } from 'react';
import { accessLabel, computeAccess } from '@ibm/core';
import { KeyRound, LogOut, Ticket } from 'lucide-react';
import { authActions, currentUser, useAuth, useStudio } from '@ibm/data';
import { AccountDialog, Avatar, Badge, useAccess } from '@ibm/ui';

/** Troca de perfil (simula login com diferentes papéis para testar o RBAC no modo demonstração). */
export function UserMenu() {
  const user = useStudio(currentUser);
  const users = useStudio((s) => s.users);
  const setCurrentUser = useStudio((s) => s.setCurrentUser);
  const [open, setOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const auth = useAuth();
  const positions = useStudio((s) => s.positions);
  const access = useAccess();
  const approver = access.supreme || access.leads.length > 0;
  return (
    <div className="relative">
      <button className="flex items-center gap-2 rounded-lg py-1 pr-2 pl-1 hover:bg-surface-2" onClick={() => setOpen((o) => !o)}>
        <Avatar name={user.name} />
        <div className="text-left leading-tight">
          <div className="text-xs font-semibold">{user.name}</div>
          <div className="text-[10px] text-muted">{accessLabel(user, access)}</div>
        </div>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-2 w-72 rounded-xl border border-line bg-surface p-1.5 shadow-2xl">
            {auth.status === 'signed_in' ? (
              <>
                <div className="px-2 py-1.5 text-[11px] text-muted">Conectado como {auth.email}</div>
                <button onClick={() => { setOpen(false); setAccountOpen(true); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-surface-2">
                  <KeyRound size={15} /> Minha conta e senha
                </button>
                {approver && (
                  <button onClick={() => { setOpen(false); setAccountOpen(true); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm font-semibold text-accent hover:bg-surface-2">
                    <Ticket size={15} /> Convidar pessoas (código de hoje)
                  </button>
                )}
                <button onClick={() => { setOpen(false); if (confirm('Sair da sua conta neste computador?')) void authActions.signOut(); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-surface-2">
                  <LogOut size={15} /> Sair
                </button>
              </>
            ) : <div className="px-2 py-1.5 text-[11px] text-muted">Entrar como (demonstração de permissões)</div>}
            {auth.status === 'demo' && <div className="max-h-[60vh] overflow-y-auto">{users.map((u) => (
              <button key={u.id} onClick={() => { setCurrentUser(u.id); setOpen(false); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-surface-2">
                <Avatar name={u.name} className="h-7 w-7" />
                <span className="flex-1 text-xs">{u.name}</span>
                <Badge>{accessLabel(u, computeAccess(u, positions)).split(' · ')[0]}</Badge>
              </button>
            ))}</div>}
          </div>
        </>
      )}
      <AccountDialog open={accountOpen} onClose={() => setAccountOpen(false)} name={user.name} />
    </div>
  );
}
