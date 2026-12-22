import { Cloud, CloudOff, HardDriveUpload, Lightbulb, Monitor, Send, SlidersVertical } from 'lucide-react';
import { useAppConfig, useAuth, useShallow, useStudio } from '@ibm/data';
import { cn } from '@ibm/ui';
import { useHardware } from '../lib/status';

function Dot({ ok, warn, icon: Icon, label, detail }: { ok: boolean; warn?: boolean; icon: typeof Cloud; label: string; detail: string }) {
  return (
    <div className="group relative flex items-center" title={`${label}: ${detail}`}>
      <Icon size={15} className={cn(ok ? 'text-ok' : warn ? 'text-warn' : 'text-muted')} />
      <span className={cn('absolute -right-0.5 -bottom-0.5 h-1.5 w-1.5 rounded-full', ok ? 'bg-ok' : warn ? 'bg-warn' : 'bg-danger/70')} />
    </div>
  );
}

export function StatusBar() {
  const s = useStudio(useShallow((x) => ({ online: x.online, outbox: x.outbox.length, last: x.lastSyncAt, tb: x.settings.terabox.connected, dmx: x.settings.dmx.output })));
  const hw = useHardware();
  const tg = useAppConfig((c) => c.values);
  const outputs = Object.values(hw.outputsOpen).filter(Boolean).length;
  const cloudConfigured = !!import.meta.env.VITE_SUPABASE_URL;
  const offline = useAuth((a) => !!a.offline);
  return (
    <div className="flex items-center gap-3 rounded-lg border border-line px-3 py-1.5">
      {offline && (
        <span className="rounded bg-warn/15 px-1.5 py-0.5 text-[11px] font-semibold text-warn" title="Sem internet: você entrou com a sessão guardada neste computador. Projeção, luz, som e o roteiro funcionam com o que já está aqui. As alterações ficam na fila e sobem quando a internet voltar.">
          Modo offline{s.outbox ? ` · ${s.outbox} na fila` : ''}
        </span>
      )}
      <Dot ok={cloudConfigured && s.online && s.outbox === 0} warn={!cloudConfigured || s.outbox > 0} icon={s.online ? Cloud : CloudOff} label="Nuvem"
        detail={!cloudConfigured ? `Modo local — ${s.outbox} alterações aguardando sincronização` : s.outbox ? `${s.outbox} alterações pendentes` : 'Sincronizado'} />
      <Dot ok={!!tg.telegram_group_chat_id} warn={!tg.telegram_group_chat_id} icon={Send} label="Bot do Telegram" detail={tg.telegram_group_chat_id ? `Ligado ao grupo ${tg.telegram_group_title ?? ''}` : tg.telegram_bot_username ? 'Bot ativo, falta /vincular no grupo' : 'Não ativado'} />
      <Dot ok={s.tb} icon={HardDriveUpload} label="TeraBox" detail={s.tb ? 'Conta autenticada' : 'Não autenticado'} />
      <Dot ok={hw.dmxSending} warn={s.dmx === 'none'} icon={Lightbulb} label="DMX" detail={hw.dmxSending ? `Art-Net enviando a ${hw.dmxFps} fps` : s.dmx === 'none' ? 'Saída desativada (somente preview)' : 'Sem envio'} />
      <Dot ok={hw.axios === 'connected'} icon={SlidersVertical} label="Axios 24" detail={hw.axios === 'connected' ? `Conectada (${hw.axiosLatency} ms)` : 'Desconectada'} />
      <Dot ok={outputs > 0} warn={outputs === 0} icon={Monitor} label="Saídas de vídeo" detail={`${outputs} saída(s) aberta(s)`} />
    </div>
  );
}
