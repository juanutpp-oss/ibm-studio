import { useState } from 'react';
import { MessageCircle, Repeat } from 'lucide-react';
import { POLL_OPTIONS, canAssignPosition, pollTitle, positionsBySector, weeklyRule, type ChurchEvent, type ID } from '@ibm/core';
import { useStudio } from '@ibm/data';
import { Button, Card, Dialog, Field, Input, Select } from './primitives';
import { useAccess } from './access';

const TEMPLATES: { label: string; title: string; time: string; positions: ID[] }[] = [
  { label: 'Culto de Domingo', title: 'Culto Domingo', time: '18:00', positions: ['pos_ministro', 'pos_vocal', 'pos_violao', 'pos_teclado', 'pos_baixo', 'pos_bateria', 'pos_projecao', 'pos_som', 'pos_luz', 'pos_transmissao', 'pos_foto'] },
  { label: 'Culto de Oração', title: 'Culto de Oração', time: '19:30', positions: ['pos_ministro', 'pos_violao', 'pos_projecao', 'pos_som'] },
  { label: 'Cantata', title: 'Cantata', time: '19:30', positions: ['pos_ministro', 'pos_vocal', 'pos_violao', 'pos_guitarra', 'pos_teclado', 'pos_baixo', 'pos_bateria', 'pos_projecao', 'pos_som', 'pos_luz', 'pos_foto'] },
  { label: 'Evento Especial', title: '', time: '19:00', positions: ['pos_projecao', 'pos_som'] },
];

/** Cria culto/evento — ao salvar, o bot do Telegram envia a enquete ao grupo. */
export function NewEventDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated?: (e: ChurchEvent) => void }) {
  const s = useStudio((x) => x);
  const access = useAccess();
  // Cada líder só vê e marca as funções do seu setor (Pastor/Admin: todos os setores).
  const mine = (id: ID) => canAssignPosition(access, id, s.positions);
  const sectors = positionsBySector(s.positions).map((g) => ({ ...g, positions: g.positions.filter((p) => mine(p.id)) })).filter((g) => g.positions.length);
  const [tpl, setTpl] = useState(0);
  const [title, setTitle] = useState(TEMPLATES[0].title);
  // Próximo domingo (ou hoje, se já for domingo) como sugestão.
  const [date, setDate] = useState(() => { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const [time, setTime] = useState(TEMPLATES[0].time);
  const [duration, setDuration] = useState(120);
  const [location, setLocation] = useState('');
  const [recurring, setRecurring] = useState(false);
  const [positions, setPositions] = useState<ID[]>(() => TEMPLATES[0].positions.filter(mine));
  const dateTime = `${date}T${time}`;
  const valid = title.trim().length > 1 && /^\d{4}-\d{2}-\d{2}$/.test(date);

  const pickTemplate = (i: number) => {
    setTpl(i);
    setTitle(TEMPLATES[i].title);
    setTime(TEMPLATES[i].time);
    setPositions(TEMPLATES[i].positions.filter(mine));
  };

  const submit = () => {
    const ev = s.createEvent({
      title: title.trim(), date_time: dateTime, duration_min: duration, location: location || undefined,
      recurrence_rule: recurring ? weeklyRule(dateTime) : undefined, required_position_ids: positions,
    });
    s.setActiveEvent(ev.id);
    onCreated?.(ev);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Novo culto / evento"
      className="max-w-2xl"
      footer={<>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="primary" disabled={!valid} onClick={submit}><MessageCircle size={15} /> Criar e enviar enquete</Button>
      </>}
    >
      <div className="grid gap-4 md:grid-cols-[1fr_240px]">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Modelo" className="col-span-2">
            <Select value={tpl} onChange={(e) => pickTemplate(+e.target.value)}>
              {TEMPLATES.map((t, i) => <option key={i} value={i}>{t.label}</option>)}
            </Select>
          </Field>
          <Field label="Título" className="col-span-2"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex: Cantata em Barão de Aquino" autoFocus /></Field>
          <Field label="Data"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Horário"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
          <Field label="Duração (min)"><Input type="number" min={15} step={15} value={duration} onChange={(e) => setDuration(+e.target.value)} /></Field>
          <Field label="Local (opcional)"><Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Templo IBM" /></Field>
          <label className="col-span-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} />
            <Repeat size={14} className="text-muted" /> Repetir semanalmente
          </label>
          <Field label="Funções necessárias" className="col-span-2" hint={access.supreme ? undefined : 'Você vê só as funções do seu setor. Os outros líderes põem as deles depois, na escala.'}>
            <div className="flex flex-col gap-2.5">
              {sectors.map((g) => {
                const all = g.positions.every((p) => positions.includes(p.id));
                return (
                  <div key={g.id}>
                    <div className="mb-1 flex items-center gap-2">
                      <span className="text-[11px] font-bold tracking-wide text-muted uppercase">{g.label}</span>
                      <button type="button" className="text-[11px] text-muted underline-offset-2 hover:text-fg hover:underline"
                        onClick={() => setPositions(all ? positions.filter((x) => !g.positions.some((p) => p.id === x)) : [...new Set([...positions, ...g.positions.map((p) => p.id)])])}>
                        {all ? 'desmarcar' : 'marcar todas'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {g.positions.map((p) => {
                        const on = positions.includes(p.id);
                        return (
                          <button key={p.id} type="button" onClick={() => setPositions(on ? positions.filter((x) => x !== p.id) : [...positions, p.id])}
                            className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-accent bg-accent/15 text-fg' : 'border-line text-muted'}`}>
                            {p.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {!sectors.length && <p className="text-xs text-muted">Você não lidera nenhum setor: o culto é criado sem funções.</p>}
            </div>
          </Field>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted">Prévia da enquete no grupo do Telegram</div>
          <Card className="rounded-2xl border-0 bg-[#17212b] p-3 text-white">
            <div className="mb-2 text-sm font-semibold">{valid ? pollTitle({ title, date_time: dateTime }) : 'Título (dd/mm)'}</div>
            <div className="mb-2 text-[11px] opacity-70">Enquete · votos visíveis</div>
            {POLL_OPTIONS.map((o) => (
              <div key={o} className="mb-1.5 flex items-center gap-2 text-sm">
                <span className="h-4 w-4 rounded-full border-2 border-white/60" /> {o}
              </div>
            ))}
            <div className="mt-2 text-right text-[10px] opacity-60">Bot do IBM Studio</div>
          </Card>
          <p className="mt-2 text-[11px] text-muted">As respostas chegam em tempo real no painel de montagem da escala. Na nuvem, a enquete só vai se o grupo estiver vinculado (/vincular); se não for, use “Enviar enquete no Telegram” na escala.</p>
        </div>
      </div>
    </Dialog>
  );
}
