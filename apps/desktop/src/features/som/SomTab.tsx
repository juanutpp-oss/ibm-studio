import { useCallback, useEffect, useState } from 'react';
import { Activity, ExternalLink, Mic, PanelRightClose, PanelRightOpen, Plug, RefreshCw, Save, SlidersVertical, Wifi, WifiOff } from 'lucide-react';
import { formatDuration, uid, type AudioConsoleProfile } from '@ibm/core';
import { positionName, schedulesOfEvent, useStudio } from '@ibm/data';
import { Badge, Button, Card, EmptyState, Input, SectionTitle, Select, ServiceOrder, cn } from '@ibm/ui';
import { isTauri, openConsoleWindow, pingHost } from '../../lib/platform';
import { useHardware } from '../../lib/status';
import { useLiturgyLive } from '../../components/LiveClock';

const IP_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

export function consoleUrl(p: Pick<AudioConsoleProfile, 'ip_address' | 'port' | 'path'>) {
  return `http://${p.ip_address}${p.port && p.port !== 80 ? `:${p.port}` : ''}${p.path ?? '/'}`;
}

export function SomTab() {
  const s = useStudio((x) => x);
  const hw = useHardware();
  const def = s.audioProfiles.find((p) => p.is_default) ?? s.audioProfiles[0];
  const [profileId, setProfileId] = useState(def?.id ?? '');
  const profile = s.audioProfiles.find((p) => p.id === profileId);
  const [ip, setIp] = useState(profile?.ip_address ?? '');
  const [port, setPort] = useState(profile?.port ?? 80);
  const [connecting, setConnecting] = useState(false);
  const [showUi, setShowUi] = useState(false);
  const [panel, setPanel] = useState(true);
  const validIp = IP_RE.test(ip);

  useEffect(() => { if (profile) { setIp(profile.ip_address); setPort(profile.port ?? 80); } }, [profileId]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = useCallback(async () => {
    if (!IP_RE.test(ip)) return;
    setConnecting(true);
    const ms = await pingHost(ip, port);
    setConnecting(false);
    useHardware.getState().set({ axios: ms === null ? 'disconnected' : 'connected', axiosLatency: ms });
    if (ms !== null) {
      setShowUi(true);
      if (profile) s.upsert('audioProfiles', { ...profile, last_connected_at: new Date().toISOString() });
    }
  }, [ip, port, profile, s]);

  // Conexão automática ao abrir + monitor de latência a cada 5 s
  useEffect(() => { void connect(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (hw.axios !== 'connected') return;
    const t = setInterval(async () => {
      const ms = await pingHost(ip, port);
      useHardware.getState().set({ axios: ms === null ? 'disconnected' : 'connected', axiosLatency: ms });
    }, 5000);
    return () => clearInterval(t);
  }, [hw.axios, ip, port]);

  const saveProfile = (asNew: boolean) => {
    if (!validIp) return;
    if (asNew || !profile) {
      const name = prompt('Nome do perfil de rede (ex: Cantata — roteador portátil):', 'Novo perfil');
      if (!name) return;
      const p: AudioConsoleProfile = { id: uid('aud'), name, model: 'Duonn Axios 24', ip_address: ip, port, is_default: s.audioProfiles.length === 0 };
      s.upsert('audioProfiles', p);
      setProfileId(p.id);
    } else {
      s.upsert('audioProfiles', { ...profile, ip_address: ip, port });
    }
  };
  const makeDefault = () => {
    for (const p of s.audioProfiles) s.upsert('audioProfiles', { ...p, is_default: p.id === profileId });
  };

  const url = consoleUrl({ ip_address: ip, port });
  const mixedContentRisk = !isTauri() && location.protocol === 'https:';

  return (
    <div className="flex h-full flex-col">
      {/* Barra de conexão */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <SlidersVertical size={18} className="text-muted" />
        <span className="mr-2 text-sm font-semibold">Duonn Axios 24</span>
        <Select value={profileId} onChange={(e) => setProfileId(e.target.value)} className="w-56">
          {s.audioProfiles.map((p) => <option key={p.id} value={p.id}>{p.name}{p.is_default ? ' ★' : ''}</option>)}
        </Select>
        <Input value={ip} onChange={(e) => setIp(e.target.value.trim())} placeholder="192.168.1.100" className={cn('w-40 font-mono', ip && !validIp && 'border-danger')} />
        <span className="text-muted">:</span>
        <Input type="number" value={port} onChange={(e) => setPort(+e.target.value || 80)} className="w-20 font-mono" />
        <Button variant="primary" disabled={!validIp || connecting} onClick={() => void connect()}>
          {connecting ? <RefreshCw size={14} className="animate-spin" /> : <Plug size={14} />} {hw.axios === 'connected' ? 'Reconectar' : 'Conectar'}
        </Button>
        <Button onClick={() => saveProfile(false)} disabled={!validIp} title="Salvar IP no perfil"><Save size={14} /> Salvar IP</Button>
        <Button variant="ghost" size="sm" onClick={() => saveProfile(true)}>+ Perfil</Button>
        {profile && !profile.is_default && <Button variant="ghost" size="sm" onClick={makeDefault}>Tornar padrão</Button>}
        <div className="ml-auto flex items-center gap-2">
          {hw.axios === 'connected'
            ? <Badge tone="ok" className="px-2.5 py-1 text-xs"><Wifi size={13} /> Conectado ({hw.axiosLatency} ms)</Badge>
            : <Badge tone="danger" className="px-2.5 py-1 text-xs"><WifiOff size={13} /> Desconectado / Verifique a Rede</Badge>}
          <Button size="sm" onClick={async () => { const ms = await pingHost(ip, port); useHardware.getState().set({ axios: ms === null ? 'disconnected' : 'connected', axiosLatency: ms }); }}><Activity size={13} /> Ping</Button>
          <Button size="sm" disabled={!validIp} onClick={() => void openConsoleWindow(url)}><ExternalLink size={13} /> Janela separada</Button>
          <Button size="icon" variant="ghost" onClick={() => setPanel((p) => !p)} title="Painel do culto">{panel ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}</Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="relative m-3 mr-0 min-w-0 flex-1 overflow-hidden rounded-xl border border-line bg-black shadow-[0_8px_30px_-12px_rgba(0,0,0,.6)]">
          {showUi && validIp ? (
            <>
              <iframe title="Duonn Axios 24" src={url} className="h-full w-full border-0 bg-white" />
              {mixedContentRisk && (
                <div className="absolute inset-x-4 top-4 rounded-lg border border-warn/40 bg-bg/95 p-3 text-xs text-warn">
                  O navegador bloqueia páginas <b>http://</b> da rede local dentro de uma página <b>https://</b>. No IBM Studio Desktop isso não acontece — ou use “Janela separada”.
                </div>
              )}
            </>
          ) : (
            <div className="flex h-full items-center justify-center p-6">
              <Card className="max-w-lg p-2">
                <EmptyState icon={<SlidersVertical size={40} />} title="Conecte a mesa de som"
                  action={<div className="flex gap-2"><Button variant="primary" disabled={!validIp} onClick={() => void connect()}><Plug size={14} /> Conectar</Button><Button disabled={!validIp} onClick={() => setShowUi(true)}>Carregar interface mesmo assim</Button></div>}>
                  <ol className="mt-1 list-inside list-decimal space-y-1 text-left">
                    <li>Ligue este computador na <b>mesma rede</b> (Wi-Fi ou cabo) da Axios 24.</li>
                    <li>Veja o <b>endereço IP</b> exibido na tela de rede da mesa.</li>
                    <li>Digite o IP acima e clique em <b>Conectar</b>. Salve o IP para conectar automaticamente da próxima vez.</li>
                  </ol>
                  <p className="mt-3 text-[11px] text-muted/80">Ainda não confirmamos o endereço exato da interface web da Axios 24 (porta e caminho). Confira no manual da Duonn.</p>
                </EmptyState>
              </Card>
            </div>
          )}
        </div>
        {panel && <SoundSidePanel />}
      </div>
    </div>
  );
}

function SoundSidePanel() {
  const s = useStudio((x) => x);
  const live = useLiturgyLive();
  const eventId = live.live.eventId ?? s.activeEventId;
  const event = s.events.find((e) => e.id === eventId);
  const sched = schedulesOfEvent(s, eventId).filter((x) => x.status !== 'declined');
  const band = sched.filter((x) => s.positions.find((p) => p.id === x.position_id)?.ministry_id === 'min_louvor');
  const vocals = band.filter((x) => ['pos_vocal', 'pos_ministro'].includes(x.position_id)).length;
  return (
    <aside className="flex w-96 shrink-0 flex-col border-l border-line bg-surface/50">
      <div className="border-b border-line p-3">
        <div className="text-sm font-semibold">{event?.title ?? 'Nenhum culto'}</div>
        {live.isLive ? (
          <div className="mt-2 rounded-lg border border-ok/40 bg-ok/10 p-2.5">
            <div className="text-[11px] font-semibold text-ok">AO VIVO · {live.item!.title}</div>
            <div className={cn('text-3xl font-bold tabular-nums', live.remaining < 0 && 'text-danger')}>{formatDuration(live.remaining)}</div>
            {live.item!.notes_audio && <div className="mt-1 text-xs"><b className="text-emerald-400">Som:</b> {live.item!.notes_audio}</div>}
            {live.next && <div className="mt-1 text-[11px] text-muted">Próximo: {live.next.title}{live.next.notes_audio ? ` — ${live.next.notes_audio}` : ''}</div>}
          </div>
        ) : <div className="text-[11px] text-muted">Inicie o culto ao vivo na aba Escala para ver o cronômetro.</div>}
      </div>
      <div className="border-b border-line p-3">
        <SectionTitle className="pb-1.5">Escalados · {band.length} no louvor</SectionTitle>
        <div className="mb-2 flex gap-1.5"><Badge tone="accent"><Mic size={11} /> {vocals} microfones de voz</Badge><Badge>{band.length - vocals} instrumentos</Badge></div>
        <div className="flex flex-wrap gap-1">
          {band.map((x) => <span key={x.id} className="rounded bg-surface-3 px-1.5 py-0.5 text-[11px]">{positionName(s, x.position_id)}: {s.users.find((u) => u.id === x.user_id)?.name.split(' ')[0]}</span>)}
          {band.length === 0 && <span className="text-[11px] text-muted">Ninguém escalado ainda.</span>}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        <SectionTitle>Ordem de culto · notas de som</SectionTitle>
        {eventId && <ServiceOrder eventId={eventId} readOnly highlight="audio" liveIndex={live.live.eventId === eventId ? live.live.itemIndex : null} />}
      </div>
    </aside>
  );
}
