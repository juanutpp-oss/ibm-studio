import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { POLL_OPTION_NO, POLL_OPTION_YES, classifyVolunteers, formatPhoneBR, pollTitle, type ID } from '@ibm/core';
import { useStudio } from '@ibm/data';
import { Badge, Select } from '@ibm/ui';

/**
 * Espelho do grupo "Escala IBM": mostra a enquete do evento e os votos em tempo real.
 * Em modo demonstração permite simular o voto de um voluntário (como se viesse do Webhook do bot).
 */
export function WhatsAppSimulator({ eventId }: { eventId: ID }) {
  const s = useStudio((x) => x);
  const event = s.events.find((e) => e.id === eventId)!;
  const groups = classifyVolunteers(s.users, s.availabilities, eventId);
  const [voter, setVoter] = useState(groups.uncertain[0]?.user.id ?? s.users[0].id);
  const total = groups.available.length + groups.unavailable.length;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  const connected = s.settings.whatsapp.connection_status === 'connected';

  return (
    <>
      <div className="flex items-center gap-2 border-b border-line bg-[#0b3d2e] px-3 py-2.5 text-white">
        <MessageCircle size={16} />
        <div className="leading-tight">
          <div className="text-sm font-semibold">{s.settings.whatsapp.group_name}</div>
          <div className="text-[10px] opacity-70">Somente administradores enviam mensagens</div>
        </div>
        <Badge tone={connected ? 'ok' : 'warn'} className="ml-auto">{connected ? 'Bot online' : 'Demo'}</Badge>
      </div>
      <div className="flex-1 overflow-y-auto bg-[#0d1418] p-3">
        <div className="rounded-xl rounded-tl-none bg-[#1f2c33] p-3 text-white shadow">
          <div className="mb-1 text-[11px] font-semibold text-emerald-400">ChatBot IBM Studio</div>
          <div className="mb-2 text-sm font-semibold">{pollTitle(event)}</div>
          {[{ label: POLL_OPTION_YES, list: groups.available }, { label: POLL_OPTION_NO, list: groups.unavailable }].map((o) => (
            <div key={o.label} className="mb-2">
              <div className="flex items-center justify-between text-sm"><span>{o.label}</span><span className="text-xs opacity-70">{o.list.length}</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct(o.list.length)}%` }} /></div>
              <div className="mt-1 flex flex-wrap gap-1">
                {o.list.map((v) => <span key={v.user.id} className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">{v.user.name.split(' ')[0]}</span>)}
              </div>
            </div>
          ))}
          <div className="mt-1 text-[10px] opacity-60">{groups.uncertain.length} pessoa(s) ainda não votaram</div>
        </div>
      </div>
      <div className="space-y-2 border-t border-line p-3">
        <div className="text-[11px] font-semibold text-muted">Simular voto recebido pelo Webhook</div>
        <Select value={voter} onChange={(e) => setVoter(e.target.value)} className="w-full text-xs">
          {s.users.map((u) => <option key={u.id} value={u.id}>{u.name} — {formatPhoneBR(u.whatsapp_phone)}</option>)}
        </Select>
        <div className="grid grid-cols-3 gap-1.5">
          <button className="rounded-lg bg-ok/15 py-1.5 text-xs font-medium text-ok hover:bg-ok/25" onClick={() => s.setAvailability(eventId, voter, 'available', 'whatsapp_poll')}>Vou estar</button>
          <button className="rounded-lg bg-danger/15 py-1.5 text-xs font-medium text-danger hover:bg-danger/25" onClick={() => s.setAvailability(eventId, voter, 'unavailable', 'whatsapp_poll')}>Não posso ir</button>
          <button className="rounded-lg bg-surface-3 py-1.5 text-xs font-medium text-muted hover:text-fg" onClick={() => s.setAvailability(eventId, voter, 'uncertain', 'whatsapp_poll')}>Retirar voto</button>
        </div>
      </div>
    </>
  );
}
