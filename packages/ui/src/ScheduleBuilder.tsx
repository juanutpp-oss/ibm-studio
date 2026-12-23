import { useMemo, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, CircleHelp, Plus, Trash2, UserPlus, XCircle } from 'lucide-react';
import { canAssignPosition, classifyVolunteers, positionsBySector, detectConflicts, wouldConflict, type ClassifiedVolunteer, type ID, type ScheduleStatus } from '@ibm/core';
import { useAccess } from './access';
import { useStudio, positionName as posName } from '@ibm/data';
import { Avatar, Badge, Button, Dialog, SectionTitle, Card } from './primitives';
import { cn } from './cn';

const STATUS_TONE: Record<ScheduleStatus, 'warn' | 'ok' | 'danger'> = { pending: 'warn', confirmed: 'ok', declined: 'danger' };
const STATUS_LABEL: Record<ScheduleStatus, string> = { pending: 'Aguardando', confirmed: 'Confirmado', declined: 'Recusou' };

export function AvailabilityBadge({ status }: { status: ClassifiedVolunteer['status'] }) {
  if (status === 'available') return <Badge tone="ok"><CheckCircle2 size={11} /> Vou estar</Badge>;
  if (status === 'unavailable') return <Badge tone="neutral"><XCircle size={11} /> Não posso ir</Badge>;
  return <Badge tone="warn"><CircleHelp size={11} /> (Incerto)</Badge>;
}

/** Tela de montagem de escala com classificação visual da enquete (app e Telegram). */
export function ScheduleBuilder({ eventId, readOnly = false, compact = false }: { eventId: ID; readOnly?: boolean; compact?: boolean }) {
  const access = useAccess();
  const positionsAll = useStudio((x) => x.positions);
  /** Líder só escala as funções da área dele (Pastor/Admin: todas). */
  const canPos = (pid: ID) => !readOnly && canAssignPosition(access, pid, positionsAll);
  const s = useStudio((x) => x);
  const event = s.events.find((e) => e.id === eventId);
  const [picking, setPicking] = useState<ID | null>(null);
  const [addingPosition, setAddingPosition] = useState(false);
  const pName = (id: ID) => posName(s, id);
  const conflicts = useMemo(() => detectConflicts(eventId, s.schedules, s.events, pName), [eventId, s.schedules, s.events]);
  if (!event) return null;
  const schedules = s.schedules.filter((x) => x.event_id === eventId);
  const groups = classifyVolunteers(s.users, s.availabilities, eventId);
  const conflictUsers = new Set(conflicts.map((c) => c.user_id));

  // Agrupa por setor. Líder (não Pastor/Admin) editando vê só as funções do seu setor.
  const showAll = readOnly || access.supreme;
  const sectorGroups = positionsBySector(positionsAll.filter((p) => event.required_position_ids.includes(p.id)))
    .map((g) => ({ id: g.id, label: g.label, ids: g.positions.map((p) => p.id).filter((pid) => showAll || canPos(pid)) }))
    .filter((g) => g.ids.length);
  const unknown = event.required_position_ids.filter((pid) => !positionsAll.some((p) => p.id === pid));
  if (unknown.length && showAll) sectorGroups.push({ id: 'x', label: 'Outras', ids: unknown });
  const hiddenCount = event.required_position_ids.length - sectorGroups.reduce((a, g) => a + g.ids.length, 0);
  const renderPosition = (pid: ID) => {
            const assigned = schedules.filter((x) => x.position_id === pid);
            return (
              <Card key={pid} className={cn('flex items-center transition-colors gap-3 p-2.5 hover:border-[color-mix(in_oklab,var(--tab,var(--accent))_40%,var(--line))]', compact && 'flex-wrap gap-2')}>
                <div className="w-24 shrink-0 text-xs font-semibold text-muted">{pName(pid)}</div>
                <div className={cn('flex min-w-0 flex-1 flex-wrap gap-1.5', compact && 'order-last basis-full')}>
                  {assigned.length === 0 && <span className="text-xs text-muted/70 italic">Ninguém escalado</span>}
                  {assigned.map((a) => {
                    const user = s.users.find((u) => u.id === a.user_id);
                    return (
                      <span key={a.id} className={cn('group inline-flex items-center gap-1.5 rounded-full border border-line bg-bg py-0.5 pr-1 pl-0.5 text-xs', conflictUsers.has(a.user_id) && 'border-danger')}>
                        <Avatar name={user?.name ?? '?'} className="h-6 w-6 text-[10px]" />
                        <span className="max-w-[120px] truncate">{user?.name}</span>
                        <Badge tone={STATUS_TONE[a.status]}>{STATUS_LABEL[a.status]}</Badge>
                        {canPos(pid) && (
                          <button className="rounded p-0.5 text-muted opacity-0 group-hover:opacity-100 hover:text-danger" onClick={() => s.unassign(a.id)} aria-label="Remover">
                            <Trash2 size={12} />
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
                {canPos(pid) && <Button size="sm" variant="outline" className={cn(compact && 'ml-auto')} onClick={() => setPicking(pid)}><UserPlus size={14} /> Escalar</Button>}
              </Card>
            );
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2">
        <Summary tone="ok" label="Disponíveis" value={groups.available.length} />
        <Summary tone="warn" label="(Incertos)" value={groups.uncertain.length} />
        <Summary tone="neutral" label="Indisponíveis" value={groups.unavailable.length} />
      </div>

      {conflicts.length > 0 && (
        <Card className="border-danger/40 bg-danger/10 p-3 text-sm">
          <div className="mb-1 flex items-center gap-2 font-semibold text-danger"><AlertTriangle size={16} /> Conflitos de escala</div>
          <ul className="list-inside list-disc text-xs text-fg/90">
            {conflicts.map((c, i) => <li key={i}><b>{s.users.find((u) => u.id === c.user_id)?.name}</b>: {c.message}</li>)}
          </ul>
        </Card>
      )}

      <div>
        <SectionTitle right={!readOnly && <Button size="sm" variant="ghost" onClick={() => setAddingPosition(true)}><Plus size={14} /> Função</Button>}>
          Funções do culto
        </SectionTitle>
        <div className="@container"><div className={cn('grid gap-2', compact ? 'grid-cols-1' : 'grid-cols-1 @3xl:grid-cols-2')}>
          {sectorGroups.flatMap((g) => [
            <div key={`h-${g.id}`} className="col-span-full mt-1 text-[11px] font-bold tracking-wide text-muted uppercase">{g.label}</div>,
            ...g.ids.map((pid) => renderPosition(pid)),
          ])}
          {hiddenCount > 0 && <p className="col-span-full text-[11px] text-muted">+ {hiddenCount} função(ões) de outros setores — quem escala é o líder de cada setor.</p>}
        </div></div>
      </div>

      {picking && <VolunteerPicker eventId={eventId} positionId={picking} onClose={() => setPicking(null)} />}
      <Dialog open={addingPosition} onClose={() => setAddingPosition(false)} title="Adicionar função ao culto">
        <div className="flex flex-wrap gap-2">
          {s.positions.filter((p) => !event.required_position_ids.includes(p.id) && canPos(p.id)).map((p) => (
            <Button key={p.id} size="sm" onClick={() => { s.updateEvent(eventId, { required_position_ids: [...event.required_position_ids, p.id] }); setAddingPosition(false); }}>
              {p.name}
            </Button>
          ))}
        </div>
      </Dialog>
    </div>
  );
}

function Summary({ tone, label, value }: { tone: 'ok' | 'warn' | 'neutral'; label: string; value: number }) {
  const c = tone === 'ok' ? 'text-ok border-ok/30 bg-ok/10' : tone === 'warn' ? 'text-warn border-warn/30 bg-warn/10' : 'text-muted border-line bg-surface-2';
  return (
    <div className={cn('rounded-xl border px-3 py-2', c)}>
      <div className="text-xl font-bold tabular-nums">{value}</div>
      <div className="text-[11px] font-medium">{label}</div>
    </div>
  );
}

export function VolunteerPicker({ eventId, positionId, onClose }: { eventId: ID; positionId: ID; onClose: () => void }) {
  const s = useStudio((x) => x);
  const [onlySkilled, setOnlySkilled] = useState(true);
  const [confirmUncertain, setConfirmUncertain] = useState<ClassifiedVolunteer | null>(null);
  const pName = (id: ID) => posName(s, id);
  const groups = classifyVolunteers(s.users, s.availabilities, eventId, onlySkilled ? (u) => u.position_ids.includes(positionId) : undefined);
  const already = new Set(s.schedules.filter((x) => x.event_id === eventId && x.position_id === positionId).map((x) => x.user_id));

  const doAssign = (v: ClassifiedVolunteer) => {
    s.assign(eventId, positionId, v.user.id);
    onClose();
  };
  const tryAssign = (v: ClassifiedVolunteer) => {
    if (v.status === 'uncertain') { setConfirmUncertain(v); return; }
    doAssign(v);
  };

  const Row = ({ v }: { v: ClassifiedVolunteer }) => {
    const conflicts = wouldConflict(eventId, v.user.id, positionId, s.schedules, s.events, pName);
    const isIn = already.has(v.user.id);
    return (
      <button
        disabled={isIn}
        onClick={() => tryAssign(v)}
        className={cn(
          'flex w-full items-center gap-3 rounded-lg border px-2.5 py-2 text-left transition hover:bg-surface-2 disabled:cursor-default',
          v.status === 'available' && 'border-ok/30 bg-ok/5',
          v.status === 'uncertain' && 'border-warn/30',
          v.status === 'unavailable' && 'border-line opacity-40 grayscale',
        )}
      >
        <Avatar name={v.user.name} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{v.user.name}</div>
          <div className="truncate text-[11px] text-muted">{v.user.position_ids.map(pName).join(' · ')}</div>
          {conflicts.length > 0 && <div className="mt-0.5 flex items-center gap-1 text-[11px] text-danger"><AlertTriangle size={11} />{conflicts[0].message}</div>}
        </div>
        {isIn ? <Badge tone="accent"><Check size={11} /> Escalado</Badge> : <AvailabilityBadge status={v.status} />}
      </button>
    );
  };

  return (
    <>
      <Dialog open onClose={onClose} title={`Escalar — ${pName(positionId)}`} className="max-w-xl">
        <label className="mb-3 flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={onlySkilled} onChange={(e) => setOnlySkilled(e.target.checked)} /> Mostrar só quem exerce esta função
        </label>
        <div className="flex flex-col gap-4">
          <div>
            <SectionTitle><span className="text-ok">Disponíveis · Vou estar ({groups.available.length})</span></SectionTitle>
            <div className="flex flex-col gap-1.5">{groups.available.map((v) => <Row key={v.user.id} v={v} />)}</div>
            {groups.available.length === 0 && <p className="px-1 text-xs text-muted">Ninguém confirmou ainda.</p>}
          </div>
          <div>
            <SectionTitle><span className="text-warn">(Incertos) · Não responderam ({groups.uncertain.length})</span></SectionTitle>
            <div className="flex flex-col gap-1.5">{groups.uncertain.map((v) => <Row key={v.user.id} v={v} />)}</div>
          </div>
          {groups.unavailable.length > 0 && (
            <div className="border-t border-line pt-3">
              <SectionTitle>Indisponíveis ({groups.unavailable.length})</SectionTitle>
              <div className="flex flex-col gap-1.5">{groups.unavailable.map((v) => <Row key={v.user.id} v={v} />)}</div>
            </div>
          )}
        </div>
      </Dialog>
      <Dialog
        open={!!confirmUncertain}
        onClose={() => setConfirmUncertain(null)}
        title="Voluntário (Incerto)"
        footer={<>
          <Button onClick={() => setConfirmUncertain(null)}>Cancelar</Button>
          <Button variant="primary" onClick={() => { const v = confirmUncertain!; setConfirmUncertain(null); doAssign(v); }}>Escalar mesmo assim</Button>
        </>}
      >
        <p className="text-sm"><b>{confirmUncertain?.user.name}</b> ainda não respondeu à enquete (app ou Telegram). Deseja escalar mesmo assim? A pessoa ficará como <i>Aguardando confirmação</i>.</p>
      </Dialog>
    </>
  );
}
