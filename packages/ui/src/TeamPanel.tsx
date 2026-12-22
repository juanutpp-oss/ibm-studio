import { useMemo, useState } from 'react';
import { Check, Clock, Crown, Loader2, LogOut, Search, ShieldCheck, Trash2, UserCog, UserPlus, X } from 'lucide-react';
import {
  AREA_LABELS, ROLE_LABELS, canApprove, canManagePeople, formatPhoneBR, type ID, type MemberStatus, type Role, type User,
} from '@ibm/core';
import { approveMember, authActions, setMemberAccess, useStudio } from '@ibm/data';
import { useAccess } from './access';
import { cn } from './cn';
import { Avatar, Badge, Button, Card, Dialog, Field, Input, Select } from './primitives';
import { InviteCodeCard } from './AccountDialog';

const AREAS = ['min_louvor', 'min_midia', 'min_som', 'min_luz', 'min_infantil'];

/** Tela de quem acabou de se inscrever e espera o líder/pastor aprovar. */
export function PendingApproval({ name }: { name: string }) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <Card className="anim-enter w-full max-w-md space-y-4 p-6 text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-warn/15 text-warn"><Clock size={30} /></span>
        <div>
          <h2 className="text-xl font-bold">Quase lá, {name.split(' ')[0]}!</h2>
          <p className="mt-1 text-sm text-muted">Seu cadastro foi recebido. Agora o <b className="text-fg">líder da sua área</b> ou o <b className="text-fg">Pastor</b> precisa aprovar a sua entrada. Assim que aprovarem, abra o app de novo.</p>
        </div>
        <div className="flex justify-center gap-2">
          <Button variant="primary" onClick={() => location.reload()}>Já fui aprovado — atualizar</Button>
          <Button onClick={() => { if (confirm('Sair da sua conta neste aparelho?')) void authActions.signOut(); }}><LogOut size={14} /> Sair</Button>
        </div>
      </Card>
    </div>
  );
}

function areasOf(u: User, ministryOf: Map<ID, ID>): ID[] {
  return [...new Set([...u.position_ids.map((p) => ministryOf.get(p)).filter(Boolean) as ID[], ...(u.leader_of ?? [])])];
}

/**
 * Equipe: aprovar quem entrou (líder: só da área dele; Pastor/Admin: todos) e, para Pastor/Admin,
 * definir líderes, funções, papel e remover pessoas.
 */
export function TeamPanel({ compact }: { compact?: boolean }) {
  const users = useStudio((s) => s.users);
  const positions = useStudio((s) => s.positions);
  const me = useStudio((s) => s.currentUserId);
  const access = useAccess();
  const manage = canManagePeople(access);
  const [q, setQ] = useState('');
  const [area, setArea] = useState<string>('');
  const [editing, setEditing] = useState<User | null>(null);
  const [busy, setBusy] = useState<ID | null>(null);
  const [err, setErr] = useState('');
  const ministryOf = useMemo(() => new Map(positions.map((p) => [p.id, p.ministry_id])), [positions]);

  const pending = users.filter((u) => u.status === 'pending' && canApprove(access, u, positions));
  const leaderRequests = manage ? users.filter((u) => (u.status ?? 'active') === 'active' && (u.requested_leader_of ?? []).length) : [];
  const visibleAreas = access.supreme ? AREAS : access.leads;
  const members = users
    .filter((u) => (u.status ?? 'active') !== 'pending')
    .filter((u) => manage || areasOf(u, ministryOf).some((a) => access.leads.includes(a)))
    .filter((u) => !area || areasOf(u, ministryOf).includes(area))
    .filter((u) => !q || u.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  const run = async (id: ID, fn: () => Promise<void>) => {
    setErr(''); setBusy(id);
    try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const names = (ids: ID[]) => ids.map((p) => positions.find((x) => x.id === p)?.name ?? p).join(', ');

  return (
    <div className="space-y-4">
      {err && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{err}</p>}

      <InviteCodeCard />

      <Card className="space-y-2 p-4">
        <div className="flex items-center gap-2 text-sm font-bold"><UserPlus size={16} className="text-warn" /> Aguardando aprovação <Badge tone={pending.length ? 'warn' : 'neutral'}>{pending.length}</Badge></div>
        {!pending.length && <p className="text-sm text-muted">Ninguém esperando{access.supreme ? '' : ' na sua área'}.</p>}
        {pending.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3">
            <Avatar name={u.name} />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{u.name}</div>
              <div className="text-xs text-muted">{names(u.position_ids) || '—'}{(u.requested_leader_of ?? []).length ? ` · pediu liderança: ${(u.requested_leader_of ?? []).map((a) => AREA_LABELS[a] ?? a).join(', ')}` : ''}</div>
              {u.whatsapp_phone && <div className="text-[11px] text-muted tabular">{formatPhoneBR(u.whatsapp_phone)}</div>}
            </div>
            <Button variant="primary" size="sm" disabled={busy === u.id} onClick={() => run(u.id, () => approveMember(u.id, true))}>
              {busy === u.id ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Aprovar
            </Button>
            <Button size="sm" disabled={busy === u.id} onClick={() => { if (confirm(`Recusar a entrada de ${u.name}?`)) void run(u.id, () => approveMember(u.id, false)); }}><X size={13} /> Recusar</Button>
          </div>
        ))}
      </Card>

      {leaderRequests.length > 0 && (
        <Card className="space-y-2 p-4">
          <div className="flex items-center gap-2 text-sm font-bold"><Crown size={16} className="text-warn" /> Pedidos de liderança</div>
          {leaderRequests.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3">
              <Avatar name={u.name} />
              <div className="min-w-0 flex-1"><div className="font-semibold">{u.name}</div><div className="text-xs text-muted">Quer ser líder de: {(u.requested_leader_of ?? []).map((a) => AREA_LABELS[a] ?? a).join(', ')}</div></div>
              <Button variant="primary" size="sm" onClick={() => run(u.id, () => setMemberAccess(u.id, { role: u.role, leader_of: [...new Set([...(u.leader_of ?? []), ...(u.requested_leader_of ?? [])])], position_ids: u.position_ids, status: 'active' }))}><Crown size={13} /> Tornar líder</Button>
              <Button size="sm" onClick={() => run(u.id, () => setMemberAccess(u.id, { role: u.role, leader_of: u.leader_of ?? [], position_ids: u.position_ids, status: 'active' }))}>Recusar pedido</Button>
            </div>
          ))}
        </Card>
      )}

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-2 text-sm font-bold"><ShieldCheck size={16} className="text-accent" /> {manage ? 'Equipe' : 'Equipe da sua área'}</span>
          <div className="relative ml-auto">
            <Search size={14} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar pessoa" className="h-8 w-44 pl-8" aria-label="Buscar pessoa" />
          </div>
          {visibleAreas.length > 1 && (
            <Select value={area} onChange={(e) => setArea(e.target.value)} className="h-8 w-auto" aria-label="Filtrar por área">
              <option value="">Todas as áreas</option>
              {visibleAreas.map((a) => <option key={a} value={a}>{AREA_LABELS[a]}</option>)}
            </Select>
          )}
        </div>
        <div className={cn('grid gap-2', !compact && 'lg:grid-cols-2')}>
          {members.map((u) => (
            <div key={u.id} className={cn('flex items-center gap-3 rounded-xl border border-line p-3', u.status === 'inactive' && 'opacity-50')}>
              <Avatar name={u.name} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 font-semibold">{u.name}
                  {(u.role === 'admin' || u.role === 'pastor') && <Badge tone="accent">{ROLE_LABELS[u.role]}</Badge>}
                  {(u.leader_of ?? []).map((a) => <Badge key={a} tone="warn"><Crown size={10} /> Líder {AREA_LABELS[a]}</Badge>)}
                  {u.status === 'inactive' && <Badge tone="danger">Sem acesso</Badge>}
                </div>
                <div className="truncate text-xs text-muted">{names(u.position_ids) || 'Sem funções'}</div>
              </div>
              {manage && <Button size="sm" variant="ghost" onClick={() => setEditing(u)} aria-label={`Editar acesso de ${u.name}`}><UserCog size={15} /></Button>}
            </div>
          ))}
          {!members.length && <p className="text-sm text-muted">Ninguém encontrado.</p>}
        </div>
      </Card>

      {editing && <AccessEditor user={editing} self={editing.id === me} onClose={() => setEditing(null)} onError={setErr} />}
    </div>
  );
}

function AccessEditor({ user, self, onClose, onError }: { user: User; self: boolean; onClose: () => void; onError: (m: string) => void }) {
  const positions = useStudio((s) => s.positions);
  const [role, setRole] = useState<Role>(user.role === 'admin' || user.role === 'pastor' ? user.role : 'volunteer');
  const [leads, setLeads] = useState<ID[]>(user.leader_of ?? []);
  const [pos, setPos] = useState<ID[]>(user.position_ids);
  const [status, setStatus] = useState<MemberStatus>(user.status ?? 'active');
  const [busy, setBusy] = useState(false);
  const toggle = (list: ID[], set: (v: ID[]) => void, id: ID) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const save = async () => {
    setBusy(true);
    try { await setMemberAccess(user.id, { role, leader_of: leads, position_ids: pos, status }); onClose(); }
    catch (e) { onError((e as Error).message); onClose(); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={`Acesso de ${user.name}`}
      footer={<>
        {!self && <Button variant="ghost" className="mr-auto text-danger" onClick={() => { if (confirm(`Tirar o acesso de ${user.name}? A pessoa deixa de ver o app (dá para devolver depois).`)) setStatus('inactive'); }}><Trash2 size={14} /> Tirar acesso</Button>}
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="primary" disabled={busy} onClick={save}>{busy && <Loader2 size={14} className="animate-spin" />} Salvar</Button>
      </>}>
      <div className="space-y-4">
        <Field label="Papel" hint="Pastor e Administrador veem e mexem em tudo. Os demais veem só as áreas das funções.">
          <Select value={role} disabled={self} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="volunteer">Membro (por área)</option>
            <option value="pastor">{ROLE_LABELS.pastor}</option>
            <option value="admin">{ROLE_LABELS.admin}</option>
          </Select>
        </Field>
        {role === 'volunteer' && (
          <Field label="Líder de" hint="O líder escala só a área dele e aprova a entrada de quem é da área.">
            <div className="flex flex-wrap gap-1.5">
              {AREAS.map((a) => (
                <button type="button" key={a} onClick={() => toggle(leads, setLeads, a)} aria-pressed={leads.includes(a)}
                  className={cn('pressable inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm', leads.includes(a) ? 'border-warn bg-warn/15 font-semibold' : 'border-line text-muted')}>
                  <Crown size={13} /> {AREA_LABELS[a]}
                </button>
              ))}
            </div>
          </Field>
        )}
        <Field label="Funções">
          <div className="max-h-56 space-y-2 overflow-y-auto">
            {AREAS.map((a) => (
              <div key={a}>
                <div className="mb-1 text-[11px] font-semibold text-muted">{AREA_LABELS[a]}</div>
                <div className="flex flex-wrap gap-1.5">
                  {positions.filter((p) => p.ministry_id === a).map((p) => (
                    <button type="button" key={p.id} onClick={() => toggle(pos, setPos, p.id)} aria-pressed={pos.includes(p.id)}
                      className={cn('pressable rounded-full border px-2.5 py-1 text-xs', pos.includes(p.id) ? 'border-accent bg-accent/15 font-semibold' : 'border-line text-muted')}>{p.name}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Field>
        <Field label="Situação">
          <Select value={status} disabled={self} onChange={(e) => setStatus(e.target.value as MemberStatus)}>
            <option value="active">Ativo</option><option value="pending">Aguardando aprovação</option><option value="inactive">Sem acesso</option>
          </Select>
        </Field>
      </div>
    </Dialog>
  );
}
