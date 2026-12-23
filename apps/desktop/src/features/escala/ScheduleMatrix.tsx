import { formatDateBR } from '@ibm/core';
import { positionName, upcomingEvents, useStudio } from '@ibm/data';
import { Avatar, cn } from '@ibm/ui';

/** Matriz mensal (pessoas × cultos), no estilo de planejamento por mês. */
export function ScheduleMatrix() {
  const s = useStudio((x) => x);
  const events = upcomingEvents(s, '2026-12-01', true).slice(0, 8);
  const people = s.users.filter((u) => s.schedules.some((x) => x.user_id === u.id) || u.role === 'volunteer');
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full text-xs">
        <thead className="bg-surface-2">
          <tr>
            <th className="sticky left-0 bg-surface-2 p-2 text-left font-semibold">Pessoa</th>
            {events.map((e) => <th key={e.id} className="p-2 text-left font-semibold whitespace-nowrap">{e.title}<div className="font-normal text-muted">{formatDateBR(e.date_time, { weekday: true })}</div></th>)}
            <th className="p-2 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody>
          {people.map((u) => {
            let total = 0;
            return (
              <tr key={u.id} className="border-t border-line">
                <td className="sticky left-0 bg-surface p-2"><div className="flex items-center gap-2"><Avatar name={u.name} className="h-6 w-6 text-[10px]" />{u.name}</div></td>
                {events.map((e) => {
                  const sch = s.schedules.filter((x) => x.event_id === e.id && x.user_id === u.id);
                  const av = s.availabilities.find((a) => a.event_id === e.id && a.user_id === u.id)?.status;
                  total += sch.length;
                  return (
                    <td key={e.id} className={cn('p-2', av === 'unavailable' && 'bg-surface-2/60 text-muted')}>
                      {sch.map((x) => <span key={x.id} className={cn('mr-1 inline-block rounded px-1.5 py-0.5', x.status === 'confirmed' ? 'bg-ok/15 text-ok' : x.status === 'declined' ? 'bg-danger/15 text-danger line-through' : 'bg-warn/15 text-warn')}>{positionName(s, x.position_id)}</span>)}
                      {!sch.length && (av === 'unavailable' ? 'indisp.' : av === 'available' ? <span className="text-ok/70">disp.</span> : '')}
                    </td>
                  );
                })}
                <td className="p-2 text-right font-semibold tabular-nums">{total}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
