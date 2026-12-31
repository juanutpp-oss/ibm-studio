import { useEffect, useRef, useState } from 'react';
import { Video, VideoOff } from 'lucide-react';
import { canBroadcastInternal, canPublishLive } from '@ibm/core';
import { itemsOfEvent, publishLive, startVideoSender, stopVideoSender, videoSenderPref, studioStore, useStudio, useVideoSender, VIDEO_MAX_VIEWERS } from '@ibm/data';
import { Button, Card, CultoAoVivo as Viewer, Select, useAccess } from '@ibm/ui';

/** Aba "Ao vivo": acompanhar o culto (Ministério Infantil e quem estiver fora da sala). */
export function CultoAoVivo() {
  const access = useAccess();
  return <div className="h-full overflow-y-auto"><Viewer extra={canBroadcastInternal(access) ? <InternalVideoButton /> : null} /></div>;
}

function InternalVideoButton() {
  const on = useVideoSender((x) => x.on);
  const viewers = useVideoSender((x) => x.viewers);
  return on
    ? <Button size="sm" onClick={() => void stopVideoSender()}><VideoOff size={14} />Parar vídeo interno · {viewers} assistindo</Button>
    : <span className="text-xs text-muted">O vídeo interno é ligado na aba Transmissão.</span>;
}

/** Cartão na Transmissão: escolher a câmera e ligar/desligar o vídeo interno (independente da live pública). */
export function InternalVideoCard() {
  const { on, viewers, error, deviceLabel } = useVideoSender();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [dev, setDev] = useState(() => videoSenderPref().deviceId || localStorage.getItem('ibm-internal-video-dev') || '');
  useEffect(() => {
    const load = () => navigator.mediaDevices?.enumerateDevices().then((d) => setDevices(d.filter((x) => x.kind === 'videoinput'))).catch(() => {});
    load();
    navigator.mediaDevices?.addEventListener?.('devicechange', load);
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', load);
  }, [on]);
  return (
    <Card className="space-y-2 p-3">
      <div className="flex items-center gap-2 text-sm font-semibold"><Video size={15} />Vídeo interno (Ministério Infantil)</div>
      <p className="text-xs text-muted">Se o app fechar ou recarregar com o vídeo ligado, ele religa sozinho ao abrir de novo. Manda a imagem de uma câmera só para quem acompanha pela aba <b>Ao vivo</b> (rede da igreja). Não passa pela live pública nem pela Projeção. Para usar a imagem do OBS, escolha a "OBS Virtual Camera".</p>
      <Select aria-label="Câmera do vídeo interno" value={dev} disabled={on} onChange={(e) => { setDev(e.target.value); localStorage.setItem('ibm-internal-video-dev', e.target.value); }}>
        <option value="">Câmera padrão</option>
        {devices.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Câmera ${i + 1}`}</option>)}
      </Select>
      {on ? (
        <div className="flex items-center gap-2">
          <span className="flex-1 truncate text-xs"><span className="mr-1 inline-block h-2 w-2 animate-pulse rounded-full bg-danger" />{deviceLabel} · {viewers}/{VIDEO_MAX_VIEWERS} assistindo</span>
          <Button size="sm" onClick={() => void stopVideoSender()}><VideoOff size={14} />Desligar</Button>
        </div>
      ) : <Button size="sm" variant="primary" onClick={() => void startVideoSender(dev || undefined, devices.find((d) => d.deviceId === dev)?.label ?? '')}><Video size={14} />Ligar vídeo interno</Button>}
      {error && <p className="text-xs text-danger">{error}</p>}
    </Card>
  );
}

const lightItems = (eventId: string | null) => {
  const st = studioStore.getState();
  return itemsOfEvent(st, eventId).map((i) => ({ title: i.title, type: i.type, duration_sec: i.duration_sec,
    // Recados por área vão junto: quem está em outro PC/celular (Luz, Mídia, Banda) recebe durante o culto.
    ...(i.notes_projection ? { notes_projection: i.notes_projection } : {}), ...(i.notes_lighting ? { notes_lighting: i.notes_lighting } : {}),
    ...(i.notes_audio ? { notes_audio: i.notes_audio } : {}), ...(i.notes_band ? { notes_band: i.notes_band } : {}) }));
};

/**
 * Publica o andamento da liturgia (que é local deste PC) para quem acompanha de fora.
 * Só quem pode (Projeção, Transmissão, líder do Louvor, Pastor/Admin). Falhar não atrapalha o culto.
 */
export function useLivePublisher() {
  const access = useAccess();
  const allowed = canPublishLive(access);
  const live = useStudio((s) => s.live);
  const items = useStudio((s) => s.serviceItems);
  const events = useStudio((s) => s.events);
  const first = useRef(true);
  useEffect(() => {
    if (!allowed) return;
    // Ao abrir o app sem culto rodando aqui, não apaga o andamento que outro PC pode estar publicando.
    if (first.current) { first.current = false; if (!live.eventId) return; }
    const ev = events.find((e) => e.id === live.eventId);
    void publishLive(live.eventId
      ? { event_id: live.eventId, event_title: ev?.title ?? 'Culto', item_index: live.itemIndex, item_started_at: live.itemStartedAt, service_started_at: live.serviceStartedAt, items: lightItems(live.eventId) }
      : { event_id: null, event_title: '', item_index: 0, item_started_at: null, service_started_at: null, items: [], ending_at: null });
  }, [allowed, live, items, events]);
  // Sinal de vida enquanto o culto roda (quem assiste sabe se este PC parou).
  useEffect(() => {
    if (!allowed || !live.eventId) return;
    const t = setInterval(() => void publishLive({}), 30_000);
    return () => clearInterval(t);
  }, [allowed, live.eventId]);
}
