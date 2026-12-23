import { useState } from 'react';
import { ChevronRight, FolderClosed, FolderOpen, History, RotateCcw, Trash2, X } from 'lucide-react';
import { formatDateBR, groupServiceItems } from '@ibm/core';
import { itemsOfEvent, pastServices, useStudio } from '@ibm/data';
import { ITEM_ICON, SectionTitle, cn, useContextMenu } from '@ibm/ui';
import type { HistoryEntry } from './Presenter';
import { useServiceLog } from './serviceLog';

const hhmm = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/**
 * Histórico: o que foi projetado agora (desde o último culto encerrado) e uma pasta para cada culto já
 * realizado. Clicando na pasta, abre o roteiro do culto (blocos e itens) e o que passou no telão.
 */
export function ServiceHistory({ onOpen, canEdit }: { onOpen: (key: string) => void; canEdit: boolean }) {
  const s = useStudio((x) => x);
  const { played, byEvent, setPlayed } = useServiceLog();
  const [open, setOpen] = useState<Set<string>>(() => new Set(['agora']));
  const menu = useContextMenu();
  const past = pastServices(s).slice(0, 30);
  if (!played.length && !past.length) return null;
  const toggle = (k: string) => setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const entryRow = (h: HistoryEntry, removable: boolean) => (
    <button key={h.key + h.at} onClick={() => onOpen(h.key)}
      onContextMenu={(e) => removable && menu.open(e, [{ label: 'Excluir do histórico', icon: <Trash2 size={14} />, danger: true, onClick: () => setPlayed((p) => p.filter((x) => !(x.key === h.key && x.at === h.at))) }])}
      className="group flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-surface-2">
      <span className="text-[10px] text-muted tabular-nums">{hhmm(h.at)}</span>
      <span className="flex-1 truncate">{h.title}</span>
      {removable && <span role="button" tabIndex={-1} title="Excluir do histórico" onClick={(e) => { e.stopPropagation(); setPlayed((p) => p.filter((x) => !(x.key === h.key && x.at === h.at))); }} className="hidden rounded p-0.5 text-muted group-hover:inline-flex hover:text-danger"><X size={12} /></span>}
    </button>
  );

  const Folder = ({ id, title, sub, children }: { id: string; title: string; sub?: string; children: React.ReactNode }) => {
    const on = open.has(id);
    return (
      <div className="mb-1 rounded-lg border border-line/60">
        <button onClick={() => toggle(id)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-surface-2">
          <ChevronRight size={12} className={cn('shrink-0 text-muted transition', on && 'rotate-90')} />
          {on ? <FolderOpen size={13} className="shrink-0 text-[var(--tab)]" /> : <FolderClosed size={13} className="shrink-0 text-muted" />}
          <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
          {sub && <span className="shrink-0 text-[10px] text-muted">{sub}</span>}
        </button>
        {on && <div className="border-t border-line/60 px-1 py-1">{children}</div>}
      </div>
    );
  };

  return (
    <div className="mt-3">
      <SectionTitle right={played.length > 0 && <button className="text-[11px] text-muted hover:text-danger" onClick={() => { if (confirm('Apagar o que foi projetado agora (fora dos cultos encerrados)?')) setPlayed([]); }}>Limpar</button>}>
        <span className="flex items-center gap-1"><History size={12} /> Histórico</span>
      </SectionTitle>
      {played.length > 0 && (
        <Folder id="agora" title="Projetado agora" sub={`${played.length}`}>
          {played.slice().reverse().map((h) => entryRow(h, true))}
        </Folder>
      )}
      {past.map((ev) => {
        const groups = groupServiceItems(itemsOfEvent(s, ev.id));
        const log = byEvent[ev.id];
        return (
          <Folder key={ev.id} id={ev.id} title={ev.title} sub={formatDateBR(ev.date_time, { weekday: true })}>
            {log?.startedAt && <div className="px-2 pb-1 text-[10px] text-muted">ao vivo das {hhmm(log.startedAt)} às {hhmm(log.endedAt)}</div>}
            {groups.map((g) => {
              const BI = ITEM_ICON[g.block.type];
              return (
                <div key={g.block.id} className="px-2 py-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold"><BI size={12} className="shrink-0 text-muted" /><span className="truncate">{g.block.title}</span></div>
                  {g.children.map((c) => {
                    const CI = ITEM_ICON[c.type];
                    return <div key={c.id} className={cn('flex items-center gap-1.5 pl-4 text-[11px]', c.type === 'note' ? 'text-muted italic' : 'text-fg/90')}><CI size={11} className="shrink-0 text-muted" /><span className="truncate">{c.title}</span></div>;
                  })}
                </div>
              );
            })}
            {!groups.length && <p className="px-2 text-[11px] text-muted">Roteiro vazio.</p>}
            {log?.played.length ? (
              <>
                <div className="mt-1.5 px-2 text-[10px] font-semibold tracking-wide text-muted uppercase">No telão</div>
                {log.played.map((h) => entryRow(h, false))}
              </>
            ) : null}
            <div className="mt-1 flex gap-1 px-1">
              <button className="rounded px-1.5 py-0.5 text-[11px] text-muted hover:bg-surface-2 hover:text-fg" onClick={() => s.setActiveEvent(ev.id)} title="Abrir este culto na aba Escala">Ver na Escala</button>
              {canEdit && <button className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted hover:bg-surface-2 hover:text-fg" title="Voltar o culto para a lista (ex.: encerrou sem querer)"
                onClick={() => { s.updateEvent(ev.id, { status: 'published' }); s.setActiveEvent(ev.id); }}><RotateCcw size={11} /> Reabrir</button>}
            </div>
          </Folder>
        );
      })}
      {menu.node}
    </div>
  );
}
