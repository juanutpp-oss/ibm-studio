import { useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CalendarDays, CheckCircle2, ChevronDown, Clock, Music, Search, UserX, Users, XCircle } from 'lucide-react';
import {
  AREA_LABELS, computeAccess, formatDateBR, lastDays, participationReport, schedulePanorama, songReport,
} from '@ibm/core';
import { useStudio } from '@ibm/data';
import { Badge, Button, Card, Input, SectionTitle, Segmented } from './primitives';
import { TeamPanel } from './TeamPanel';
import { cn } from './cn';

type View = string;
export interface PanelTab { value: string; label: string; content: ReactNode }
type Range = '30' | '90' | '365' | 'all';
const RANGE_LABEL: Record<Range, string> = { '30': '30 dias', '90': '3 meses', '365': '12 meses', all: 'Tudo' };

/** Número em destaque (stat tile): rótulo + valor + detalhe opcional. */
function Stat({ icon, label, value, hint, tone }: { icon: ReactNode; label: string; value: ReactNode; hint?: ReactNode; tone?: 'warn' | 'danger' }) {
  return (
    <Card className="flex flex-col gap-1 p-3">
      <span className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">{icon}{label}</span>
      <span className={cn('text-2xl font-bold tabular', tone === 'warn' && 'text-warn', tone === 'danger' && 'text-danger')}>{value}</span>
      {hint && <span className="text-[11px] text-muted">{hint}</span>}
    </Card>
  );
}

/** Linha de ranking com barra fina (uma série só, uma cor; o número fica em texto ao lado). */
function BarRow({ label, sub, value, max, title }: { label: ReactNode; sub?: ReactNode; value: number; max: number; title: string }) {
  return (
    <div className="group flex items-center gap-3 rounded-md px-1 py-1.5 hover:bg-surface-2" title={title}>
      <div className="w-40 min-w-0 shrink-0 sm:w-56">
        <div className="truncate text-sm font-medium">{label}</div>
        {sub && <div className="truncate text-[11px] text-muted">{sub}</div>}
      </div>
      <div className="h-2 flex-1 rounded-full bg-surface-2">
        <div className="h-2 rounded-full bg-accent transition-[width]" style={{ width: `${max ? Math.max(4, (value / max) * 100) : 0}%` }} />
      </div>
      <span className="w-8 shrink-0 text-right text-sm font-semibold tabular">{value}</span>
    </div>
  );
}

/** Painel do Pastor: visão geral, relatório de músicas, panorama de escalas, participação e equipe. */
export function PastorPanel({ compact = false, extraTabs = [] }: { compact?: boolean; extraTabs?: PanelTab[] }) {
  const s = useStudio((x) => x);
  const [view, setView] = useState<View>('geral');
  const [range, setRange] = useState<Range>('90');
  const period = useMemo(() => lastDays(range === 'all' ? null : Number(range)), [range]);
  const nowIso = lastDays(0).to!;

  const songs = useMemo(() => songReport(s.events, s.serviceItems, s.songs, period), [s.events, s.serviceItems, s.songs, period]);
  const people = useMemo(() => participationReport(s.events, s.schedules, s.availabilities, s.users, period), [s.events, s.schedules, s.availabilities, s.users, period]);
  const pano = useMemo(() => schedulePanorama(s.events, s.schedules, s.availabilities, s.positions, nowIso, compact ? 5 : 8), [s.events, s.schedules, s.availabilities, s.positions, nowIso, compact]);

  const active = s.users.filter((u) => u.status !== 'pending' && u.status !== 'inactive');
  const pending = s.users.filter((u) => u.status === 'pending');
  const perArea = Object.entries(AREA_LABELS).map(([id, name]) => ({
    id, name,
    members: active.filter((u) => computeAccess(u, s.positions).areas.includes(id)).length,
    leaders: active.filter((u) => (u.leader_of ?? []).includes(id)).map((u) => u.name.split(' ')[0]),
  }));
  const holes = pano.reduce((n, p) => n + p.missing.length, 0);
  const waiting = pano.reduce((n, p) => n + p.pending, 0);
  const declined = pano.reduce((n, p) => n + p.declined, 0);
  const unused = s.songs.filter((x) => !songs.some((r) => r.song_id === x.id));
  const songEvents = new Set(songs.flatMap((r) => r.events.map((e) => e.id)));
  const plays = songs.reduce((n, r) => n + r.count, 0);
  const keyOf = (songId: string) => {
    const ks = s.serviceItems.filter((i) => i.song_id === songId && i.song_key && songs.find((r) => r.song_id === songId)?.events.some((e) => e.id === i.event_id)).map((i) => i.song_key as string);
    const c = new Map<string, number>(); ks.forEach((k) => c.set(k, (c.get(k) ?? 0) + 1));
    return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  const artists = [...songs.reduce((m, r) => m.set(r.artist || 'Sem artista', (m.get(r.artist || 'Sem artista') ?? 0) + r.count), new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const recent = songs.filter((r) => r.last && r.last >= lastDays(21).from!).sort((a, b) => (b.last ?? '').localeCompare(a.last ?? ''));
  const required = pano.reduce((n, p) => n + p.required, 0), filled = pano.reduce((n, p) => n + p.filled, 0);
  const missingByRole = [...pano.flatMap((p) => p.missing.map((m) => m.name)).reduce((m, n) => m.set(n, (m.get(n) ?? 0) + 1), new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]);
  const tot = people.reduce((a, p) => ({ sch: a.sch + p.scheduled, ok: a.ok + p.confirmed, no: a.no + p.declined, wait: a.wait + p.pending }), { sch: 0, ok: 0, no: 0, wait: 0 });
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');
  const extra = extraTabs.find((t) => t.value === view);

  const rangePicker = <Segmented size="sm" value={range} onChange={setRange} options={(Object.keys(RANGE_LABEL) as Range[]).map((r) => ({ value: r, label: RANGE_LABEL[r] }))} />;

  return (
    <div className="flex flex-col gap-4">
      <div className={cn('flex gap-2', compact ? 'flex-col' : 'flex-wrap items-center justify-between')}>
        <Segmented size="sm" value={view} onChange={setView} className={compact ? 'w-full' : ''} options={[
          { value: 'geral', label: 'Visão geral' }, { value: 'musicas', label: 'Músicas' }, { value: 'escalas', label: 'Escalas' },
          { value: 'pessoas', label: 'Participação' }, { value: 'equipe', label: 'Equipe' },
          ...extraTabs.map((t) => ({ value: t.value, label: t.label })),
        ]} />
        {(view === 'musicas' || view === 'pessoas') && rangePicker}
      </div>

      {view === 'geral' && (
        <>
          <div className={cn('grid gap-2', compact ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4')}>
            <Stat icon={<Users size={12} />} label="Membros ativos" value={active.length} hint={pending.length ? <span className="text-warn">{pending.length} aguardando aprovação</span> : 'ninguém aguardando'} />
            <Stat icon={<CalendarDays size={12} />} label="Próximos cultos" value={pano.length} hint={pano[0] ? `próximo: ${formatDateBR(pano[0].event.date_time, { weekday: true, time: true })}` : undefined} />
            <Stat icon={<AlertTriangle size={12} />} label="Funções sem ninguém" value={holes} hint="nos próximos cultos" tone={holes ? 'danger' : undefined} />
            <Stat icon={<Clock size={12} />} label="Sem resposta" value={waiting} hint={declined ? `${declined} recusa(s)` : 'nenhuma recusa'} tone={waiting ? 'warn' : undefined} />
          </div>
          <Card className="p-3">
            <SectionTitle>Equipes</SectionTitle>
            <div className={cn('mt-2 grid gap-2', compact ? 'grid-cols-1' : 'grid-cols-2 lg:grid-cols-4')}>
              {perArea.map((a) => (
                <div key={a.id} className="rounded-lg bg-surface-2 px-3 py-2">
                  <div className="flex items-baseline justify-between"><span className="text-sm font-semibold">{a.name}</span><span className="text-lg font-bold tabular">{a.members}</span></div>
                  <div className="truncate text-[11px] text-muted">{a.leaders.length ? `Líder: ${a.leaders.join(', ')}` : 'Sem líder definido'}</div>
                </div>
              ))}
            </div>
          </Card>
          {songs.length > 0 && (
            <Card className="p-3">
              <SectionTitle right={<button className="text-xs text-accent hover:underline" onClick={() => setView('musicas')}>Ver relatório</button>}>Mais tocadas · {RANGE_LABEL[range]}</SectionTitle>
              <div className="mt-1">{songs.slice(0, 5).map((r) => <BarRow key={r.song_id} label={r.title} sub={r.artist} value={r.count} max={songs[0].count} title={`${r.title}: ${r.count} culto(s)`} />)}</div>
            </Card>
          )}
        </>
      )}

      {view === 'musicas' && (
        <>
          <div className={cn('grid gap-2', compact ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4')}>
            <Stat icon={<CalendarDays size={12} />} label="Cultos com músicas" value={songEvents.size} hint={RANGE_LABEL[range]} />
            <Stat icon={<Music size={12} />} label="Músicas diferentes" value={songs.length} hint={`${plays} vez(es) no total`} />
            <Stat icon={<Music size={12} />} label="Média por culto" value={songEvents.size ? (plays / songEvents.size).toFixed(1) : '—'} />
            <Stat icon={<AlertTriangle size={12} />} label="Não tocadas no período" value={unused.length} hint={`de ${s.songs.length} no repertório`} tone={unused.length ? 'warn' : undefined} />
          </div>
          <div className={cn('grid gap-3', !compact && 'lg:grid-cols-3')}>
            <Card className={cn('p-3', !compact && 'lg:col-span-2')}>
              <SectionTitle>Quantas vezes cada música foi tocada · {RANGE_LABEL[range]}</SectionTitle>
              {songs.length === 0
                ? <p className="py-6 text-center text-sm text-muted">Nenhuma música nos roteiros desse período.</p>
                : <div className="mt-1">{songs.map((r) => { const k = keyOf(r.song_id); return (
                    <BarRow key={r.song_id} label={r.title} value={r.count} max={songs[0].count}
                      sub={`${r.artist ? r.artist + ' · ' : ''}${k ? `tom ${k} · ` : ''}última: ${r.last ? formatDateBR(r.last) : '—'}`}
                      title={`${r.title}\n${r.events.map((e) => `${formatDateBR(e.date)} — ${e.title}`).join('\n')}`} />
                  ); })}</div>}
            </Card>
            <div className="flex flex-col gap-3">
              <Card className="p-3">
                <SectionTitle>Tocadas nas últimas 3 semanas</SectionTitle>
                {recent.length === 0 ? <p className="py-3 text-xs text-muted">Nenhuma.</p> : (
                  <ul className="mt-1 space-y-1 text-sm">{recent.map((r) => <li key={r.song_id} className="flex justify-between gap-2"><span className="truncate">{r.title}</span><span className="shrink-0 text-xs text-muted tabular">{formatDateBR(r.last!)}</span></li>)}</ul>
                )}
                <p className="mt-2 text-[11px] text-muted">Ajuda a não repetir a mesma música em cultos seguidos.</p>
              </Card>
              <Card className="p-3">
                <SectionTitle>Artistas mais tocados</SectionTitle>
                {artists.length === 0 ? <p className="py-3 text-xs text-muted">—</p> : <div className="mt-1">{artists.map(([a, n]) => <BarRow key={a} label={a} value={n} max={artists[0][1]} title={`${a}: ${n}`} />)}</div>}
              </Card>
            </div>
          </div>
          {unused.length > 0 && (
            <UnusedSongs list={unused} compact={compact} />
          )}
        </>
      )}

      {view === 'escalas' && (
        <div className="flex flex-col gap-2">
          <div className={cn('grid gap-2', compact ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4')}>
            <Stat icon={<CalendarDays size={12} />} label="Próximos cultos" value={pano.length} />
            <Stat icon={<CheckCircle2 size={12} />} label="Funções preenchidas" value={pct(filled, required)} hint={`${filled} de ${required}`} />
            <Stat icon={<AlertTriangle size={12} />} label="Funções sem ninguém" value={holes} tone={holes ? 'danger' : undefined} />
            <Stat icon={<Clock size={12} />} label="Sem resposta" value={waiting} hint={declined ? `${declined} recusa(s)` : 'nenhuma recusa'} tone={waiting ? 'warn' : undefined} />
          </div>
          {missingByRole.length > 0 && (
            <Card className="p-3">
              <SectionTitle>Funções que mais ficam vazias</SectionTitle>
              <div className="mt-1">{missingByRole.slice(0, 8).map(([n, c]) => <BarRow key={n} label={n} value={c} max={missingByRole[0][1]} title={`${n}: vazia em ${c} culto(s)`} />)}</div>
            </Card>
          )}
          {pano.length === 0 && <p className="py-6 text-center text-sm text-muted">Nenhum culto marcado daqui para frente.</p>}
          {pano.map((p) => (
            <Card key={p.event.id} className="p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">{p.event.title}</span>
                <span className="text-xs text-muted">{formatDateBR(p.event.date_time, { weekday: true, time: true })}</span>
                <span className="ml-auto text-xs font-semibold tabular">{p.filled}/{p.required} funções</span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-surface-2"><div className="h-1.5 rounded-full bg-accent" style={{ width: `${p.required ? (p.filled / p.required) * 100 : 100}%` }} /></div>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                <Badge tone={p.confirmed ? 'ok' : 'neutral'}><CheckCircle2 size={11} /> {p.confirmed} confirmado(s)</Badge>
                {p.pending > 0 && <Badge tone="warn"><Clock size={11} /> {p.pending} sem resposta</Badge>}
                {p.declined > 0 && <Badge tone="danger"><XCircle size={11} /> {p.declined} recusa(s)</Badge>}
                {p.unavailable > 0 && <Badge><UserX size={11} /> {p.unavailable} indisponível(is)</Badge>}
              </div>
              {p.missing.length > 0 && <p className="mt-1.5 text-[11px] text-danger">Falta: {p.missing.map((m) => m.name).join(', ')}</p>}
            </Card>
          ))}
        </div>
      )}

      {view === 'pessoas' && (
        <div className={cn('grid gap-2', compact ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4')}>
          <Stat icon={<Users size={12} />} label="Pessoas escaladas" value={people.length} hint={RANGE_LABEL[range]} />
          <Stat icon={<CalendarDays size={12} />} label="Escalas no período" value={tot.sch} />
          <Stat icon={<CheckCircle2 size={12} />} label="Confirmaram" value={pct(tot.ok, tot.sch)} hint={`${tot.ok} de ${tot.sch}`} />
          <Stat icon={<XCircle size={12} />} label="Recusas" value={tot.no} hint={tot.wait ? `${tot.wait} sem resposta` : undefined} tone={tot.no ? 'warn' : undefined} />
        </div>
      )}
      {view === 'pessoas' && people.length > 0 && (
        <Card className="p-3">
          <SectionTitle>Quem mais serviu</SectionTitle>
          <div className="mt-1">{people.slice().sort((a, b) => b.scheduled - a.scheduled).slice(0, 10).map((p) => <BarRow key={p.user_id} label={p.name} sub={`${pct(p.confirmed, p.scheduled)} confirmou`} value={p.scheduled} max={Math.max(...people.map((x) => x.scheduled))} title={`${p.name}: ${p.scheduled} escala(s)`} />)}</div>
        </Card>
      )}
      {view === 'pessoas' && (
        <Card className="overflow-x-auto p-3">
          <SectionTitle>Participação · {RANGE_LABEL[range]}</SectionTitle>
          {people.length === 0 ? <p className="py-6 text-center text-sm text-muted">Ninguém escalado nesse período.</p> : (
            <table className="mt-2 w-full text-sm">
              <thead><tr className="text-left text-[11px] text-muted"><th className="py-1 font-semibold">Pessoa</th><th className="text-right font-semibold">Escalas</th><th className="text-right font-semibold">Confirmou</th><th className="text-right font-semibold">Recusou</th><th className="text-right font-semibold">Sem resp.</th><th className="text-right font-semibold">Indisp.</th></tr></thead>
              <tbody>{people.map((p) => (
                <tr key={p.user_id} className="border-t border-line">
                  <td className="py-1.5 font-medium">{p.name}</td>
                  <td className="text-right tabular">{p.scheduled}</td>
                  <td className="text-right tabular">{p.confirmed}</td>
                  <td className={cn('text-right tabular', p.declined > 0 && 'text-danger')}>{p.declined}</td>
                  <td className={cn('text-right tabular', p.pending > 0 && 'text-warn')}>{p.pending}</td>
                  <td className="text-right tabular">{p.unavailable}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Card>
      )}

      {view === 'equipe' && <TeamPanel compact={compact} />}
      {extra?.content}
      {!extra && <p className="flex items-center gap-1 text-[11px] text-muted"><Music size={11} /> Os números vêm dos roteiros e escalas salvos no app.</p>}
    </div>
  );
}

const PAGE = 24;
const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** "Não tocadas no período": fechada por padrão, com busca e de 24 em 24 (o repertório tem mais de mil músicas). */
function UnusedSongs({ list, compact }: { list: { id: string; title: string; artist?: string | null }[]; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const sorted = useMemo(() => [...list].sort((a, b) => a.title.localeCompare(b.title, 'pt-BR')), [list]);
  const f = fold(q.trim());
  const found = f ? sorted.filter((x) => fold(`${x.title} ${x.artist ?? ''}`).includes(f)) : sorted;
  const shown = found.slice(0, limit);
  return (
    <Card className="p-3">
      <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <SectionTitle className="flex-1">Não tocadas no período ({list.length})</SectionTitle>
        <span className="text-xs text-muted">{open ? 'Fechar' : 'Ver lista'}</span>
        <ChevronDown size={15} className={cn('text-muted transition-transform', open && 'rotate-180')} />
      </button>
      {!open ? <p className="text-[11px] text-muted">Músicas do repertório que não entraram em nenhum roteiro neste período. Abra para procurar uma.</p> : (
        <div className="mt-2 space-y-2">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
            <Input className="pl-8" placeholder="Procurar música ou artista" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} />
          </div>
          {found.length === 0 ? <p className="py-3 text-center text-xs text-muted">Nenhuma música encontrada.</p> : (
            <ul className={cn('grid gap-x-4 text-sm', !compact && 'sm:grid-cols-2 lg:grid-cols-3')}>
              {shown.map((x) => (
                <li key={x.id} className="flex min-w-0 items-baseline gap-1.5 border-b border-line/60 py-1">
                  <span className="truncate">{x.title}</span>{x.artist && <span className="shrink-0 truncate text-[11px] text-muted">{x.artist}</span>}
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center justify-between text-[11px] text-muted">
            <span>Mostrando {shown.length} de {found.length}</span>
            {found.length > limit && <Button size="sm" variant="ghost" onClick={() => setLimit(limit + PAGE * 2)}>Ver mais</Button>}
          </div>
        </div>
      )}
    </Card>
  );
}
