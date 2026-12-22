import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import type { ID, ServiceItem, Song } from '@ibm/core';
import { itemsOfEvent, studioStore } from '@ibm/data';
import { Button, Dialog } from '@ibm/ui';
import { hasMedia, parseMediaRef } from './mediaLibrary';

export interface CheckIssue { index: number; title: string; level: 'erro' | 'aviso'; text: string }

/** Confere, antes do culto, se tudo do roteiro funciona SEM internet neste computador. */
export async function checkService(items: ServiceItem[], songs: Song[]): Promise<CheckIssue[]> {
  const out: CheckIssue[] = [];
  const byId = new Map(songs.map((s) => [s.id, s]));
  for (const [index, it] of items.entries()) {
    const add = (level: CheckIssue['level'], text: string) => out.push({ index, title: it.title, level, text });
    if (it.type === 'song') {
      const song = it.song_id ? byId.get(it.song_id) : undefined;
      if (!song) add('erro', 'Música não está no repertório deste computador.');
      else if (!song.lyrics_slides?.length) add('erro', 'Música sem letra (nada para projetar).');
    }
    if (it.type === 'media') {
      const ref = parseMediaRef(it.media_url);
      if (!it.media_url) add('erro', 'Nenhum arquivo escolhido para este item.');
      else if (ref) { if (!(await hasMedia(ref.id))) add('erro', 'O arquivo não está neste computador (importe ou envie de novo na biblioteca).'); }
      else if (/^https?:/i.test(it.media_url)) add('aviso', 'Depende da internet. Para garantir, baixe o arquivo e coloque na biblioteca do computador.');
    }
    if (!it.duration_sec) add('aviso', 'Sem duração: a previsão de término (para o Infantil e o retorno) fica imprecisa.');
  }
  return out;
}

export function ServiceCheckButton({ eventId }: { eventId: ID | null }) {
  const [res, setRes] = useState<CheckIssue[] | null>(null);
  const [busy, setBusy] = useState(false);
  if (!eventId) return null;
  const run = async () => {
    setBusy(true);
    const st = studioStore.getState();
    try { setRes(await checkService(itemsOfEvent(st, eventId), st.songs)); } finally { setBusy(false); }
  };
  const errors = res?.filter((r) => r.level === 'erro').length ?? 0;
  return (
    <>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run()} title="Confere se o roteiro funciona sem internet neste computador"><ShieldCheck size={14} />Checar</Button>
      <Dialog open={!!res} onClose={() => setRes(null)} title="Checagem do culto (sem internet)">
        {res && (res.length === 0
          ? <p className="flex items-center gap-2 text-sm text-ok"><CheckCircle2 size={16} />Tudo certo: letras e arquivos do roteiro estão neste computador.</p>
          : (
            <div className="space-y-2">
              <p className="text-sm">{errors ? <b className="text-danger">{errors} problema(s) para resolver antes do culto.</b> : 'Nada impede o culto, mas vale conferir:'}</p>
              <ul className="max-h-80 space-y-1.5 overflow-y-auto">
                {res.map((r, i) => (
                  <li key={i} className="flex gap-2 rounded-lg border border-line p-2 text-xs">
                    <AlertTriangle size={14} className={r.level === 'erro' ? 'shrink-0 text-danger' : 'shrink-0 text-warn'} />
                    <span><b>{r.index + 1}. {r.title}</b> — {r.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </Dialog>
    </>
  );
}
