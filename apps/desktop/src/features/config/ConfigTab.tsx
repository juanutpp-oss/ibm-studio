import { useState } from 'react';
import { Cloud, Lightbulb, MessageCircle, QrCode, RotateCcw, Users } from 'lucide-react';
import { ROLE_LABELS, normalizePhone, uid, type Role, type User } from '@ibm/core';
import { useAuth, useStudio } from '@ibm/data';
import { Badge, Button, Card, Dialog, Field, Input, IntegrationsSettings, PastorPanel, SectionTitle, Select, TeamPanel, useAccess } from '@ibm/ui';
import { isTauri } from '../../lib/platform';
import { TeraboxCard } from './TeraboxCard';


export function ConfigTab() {
  const s = useStudio((x) => x);
  const [editing, setEditing] = useState<User | null>(null);
  const [qr, setQr] = useState(false);
  const authStatus = useAuth((a) => a.status);
  const access = useAccess();
  const wa = s.settings.whatsapp, dmx = s.settings.dmx, cloud = s.settings.cloud;
  if (!access.supreme) { // líder: só a Equipe da área dele
    return (
      <div className="h-full overflow-y-auto">
        <div className="mx-auto max-w-4xl space-y-4 p-6">
          <div><h1 className="text-2xl font-bold">Equipe</h1><p className="text-sm text-muted">Aprove quem entrou na sua área e convide novas pessoas.</p></div>
          <TeamPanel />
        </div>
      </div>
    );
  }
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 p-6 lg:grid-cols-2">
        <div className="col-span-full"><h1 className="text-2xl font-bold">Configurações</h1><p className="text-sm text-muted">As pessoas da equipe, conexões do app, nuvem e iluminação. Só o Pastor e o Administrador veem esta tela inteira.</p></div>

        <div className="col-span-full space-y-2">
          <SectionTitle right={<Button size="sm" onClick={() => setEditing({ id: uid('usr'), name: '', email: '', whatsapp_phone: '55', role: 'volunteer', ministry_ids: [], position_ids: [], status: 'active', created_at: new Date().toISOString() })}>+ Cadastrar pessoa</Button>}>
            <span className="flex items-center gap-2 text-sm font-bold"><span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: "color-mix(in oklab, var(--tab) 18%, transparent)", color: "var(--tab)" }}><Users size={15} /></span>Painel: visão geral, músicas, escalas e equipe</span>
          </SectionTitle>
          <PastorPanel />
        </div>

        <IntegrationsSettings />


        <Card className="anim-enter space-y-3 p-5">
          <SectionTitle right={<Badge tone={wa.connection_status === 'connected' ? 'ok' : 'warn'}>{wa.connection_status === 'connected' ? 'Conectado' : 'Desconectado'}</Badge>}>
            <span className="flex items-center gap-2 text-sm font-bold"><span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: "color-mix(in oklab, var(--tab) 18%, transparent)", color: "var(--tab)" }}><MessageCircle size={15} /></span>ChatBot WhatsApp</span>
          </SectionTitle>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Instância (Evolution API)"><Input value={wa.instance_name} onChange={(e) => s.updateSettings('whatsapp', { instance_name: e.target.value })} /></Field>
            <Field label="Nome do grupo"><Input value={wa.group_name} onChange={(e) => s.updateSettings('whatsapp', { group_name: e.target.value })} /></Field>
            <Field label="JID do grupo" className="col-span-2" hint="Preenchido automaticamente pelo bot após o pareamento (ex: 1203...@g.us)"><Input value={wa.group_jid} onChange={(e) => s.updateSettings('whatsapp', { group_jid: e.target.value })} placeholder="1203630xxxxxxxx@g.us" /></Field>
          </div>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => setQr(true)}><QrCode size={14} /> Parear via QR Code</Button>
            <Button onClick={() => s.updateSettings('whatsapp', { connection_status: wa.connection_status === 'connected' ? 'disconnected' : 'connected' })}>{wa.connection_status === 'connected' ? 'Desconectar' : 'Marcar como conectado (demo)'}</Button>
          </div>
        </Card>

        <TeraboxCard />

        <Card className="anim-enter space-y-3 p-5">
          <SectionTitle><span className="flex items-center gap-2 text-sm font-bold"><span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: "color-mix(in oklab, var(--tab) 18%, transparent)", color: "var(--tab)" }}><Cloud size={15} /></span>Nuvem (Supabase) e serviço do bot</span></SectionTitle>
          <Field label="Supabase URL"><Input value={cloud.supabase_url} onChange={(e) => s.updateSettings('cloud', { supabase_url: e.target.value })} placeholder="https://xxxx.supabase.co" /></Field>
          <Field label="Supabase anon key"><Input type="password" value={cloud.supabase_anon_key} onChange={(e) => s.updateSettings('cloud', { supabase_anon_key: e.target.value })} /></Field>
          <Field label="URL do serviço do bot"><Input value={cloud.bot_url} onChange={(e) => s.updateSettings('cloud', { bot_url: e.target.value })} placeholder="https://bot.suaigreja.org" /></Field>
          <div className="flex items-center gap-2">
            <Button variant="primary" disabled={!cloud.supabase_url || !cloud.supabase_anon_key}
              onClick={() => { if (confirm('Conectar à nuvem? O app vai reiniciar e pedir login. Os dados de demonstração deste computador NÃO serão enviados.')) location.reload(); }}>
              {authStatus === 'signed_in' ? 'Aplicar e reiniciar' : 'Conectar e fazer login'}
            </Button>
            <span className="text-xs text-muted">{authStatus === 'signed_in' ? `Conectado · ${s.outbox.length} alteração(ões) pendentes` : 'Modo demonstração (local)'}</span>
          </div>
        </Card>

        <Card className="anim-enter space-y-3 p-5">
          <SectionTitle><span className="flex items-center gap-2 text-sm font-bold"><span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: "color-mix(in oklab, var(--tab) 18%, transparent)", color: "var(--tab)" }}><Lightbulb size={15} /></span>Saída DMX</span></SectionTitle>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Protocolo">
              <Select value={dmx.output} onChange={(e) => s.updateSettings('dmx', { output: e.target.value as typeof dmx.output })}>
                <option value="none">Desativado (somente preview)</option><option value="artnet">Art-Net (UDP 6454)</option>
                <option value="sacn" disabled>sACN (pendente)</option><option value="usb" disabled>USB-DMX Enttec/FTDI (pendente)</option>
              </Select>
            </Field>
            <Field label="IP do nó Art-Net" hint="255.255.255.255 = broadcast na rede local"><Input value={dmx.target_ip} onChange={(e) => s.updateSettings('dmx', { target_ip: e.target.value })} /></Field>
            <Field label="Universo inicial (offset)"><Input type="number" min={0} value={dmx.universe} onChange={(e) => s.updateSettings('dmx', { universe: +e.target.value })} /></Field>
            <Field label="Taxa (fps)"><Input type="number" min={10} max={44} value={dmx.fps} onChange={(e) => s.updateSettings('dmx', { fps: +e.target.value })} /></Field>
          </div>
          {!isTauri() && <p className="text-[11px] text-warn">No navegador não é possível enviar UDP: o Art-Net funciona apenas no IBM Studio Desktop.</p>}
        </Card>

        {authStatus === 'demo' && <Card className="col-span-full flex items-center justify-between p-4">
          <div><div className="text-sm font-semibold">Restaurar dados de demonstração</div><div className="text-xs text-muted">Apaga as alterações locais deste computador.</div></div>
          <Button variant="danger" onClick={() => { if (confirm('Restaurar os dados de demonstração?')) s.resetDemo(); }}><RotateCcw size={14} /> Restaurar</Button>
        </Card>}
      </div>

      <Dialog open={qr} onClose={() => setQr(false)} title="Parear WhatsApp do ChatBot">
        <div className="flex flex-col items-center gap-3 text-center text-sm">
          <div className="flex h-56 w-56 items-center justify-center rounded-xl border-2 border-dashed border-line text-muted"><QrCode size={64} /></div>
          <p>O QR Code é gerado pelo serviço <code>services/whatsapp-bot</code> (Evolution API). Com o serviço rodando e a nuvem configurada, ele aparece aqui. No celular do número do bot: WhatsApp → Aparelhos conectados → Conectar aparelho.</p>
          <p className="text-[11px] text-muted">Recomendação: use um número exclusivo da igreja para o bot e torne-o administrador do grupo “Escala IBM”.</p>
        </div>
      </Dialog>
      {editing && <UserEditor user={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function UserEditor({ user, onClose }: { user: User; onClose: () => void }) {
  const s = useStudio((x) => x);
  const [d, setD] = useState(user);
  const valid = d.name.trim() && /\S+@\S+\.\S+/.test(d.email) && normalizePhone(d.whatsapp_phone).length >= 12;
  return (
    <Dialog open onClose={onClose} title={user.name ? 'Editar usuário' : 'Novo usuário'}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!valid} onClick={() => { s.upsert('users', { ...d, whatsapp_phone: normalizePhone(d.whatsapp_phone) }); onClose(); }}>Salvar</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nome" className="col-span-2"><Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
        <Field label="E-mail" hint="O mesmo e-mail com que a pessoa vai entrar (libera o acesso)"><Input type="email" value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} /></Field>
        <Field label="WhatsApp (com DDI/DDD)" hint="Obrigatório: vincula o voto da enquete à pessoa"><Input value={d.whatsapp_phone} onChange={(e) => setD({ ...d, whatsapp_phone: e.target.value })} placeholder="55 22 99999-0000" /></Field>
        <Field label="Perfil de permissão" className="col-span-2">
          <Select value={d.role} onChange={(e) => setD({ ...d, role: e.target.value as Role })}>{(['volunteer', 'pastor', 'admin'] as Role[]).map((k) => <option key={k} value={k}>{k === 'volunteer' ? 'Membro (por área)' : ROLE_LABELS[k]}</option>)}</Select>
        </Field>
        <Field label="Funções que exerce" className="col-span-2">
          <div className="flex flex-wrap gap-1.5">
            {s.positions.map((p) => {
              const on = d.position_ids.includes(p.id);
              return <button key={p.id} type="button" onClick={() => setD({ ...d, position_ids: on ? d.position_ids.filter((x) => x !== p.id) : [...d.position_ids, p.id], ministry_ids: [...new Set([...d.ministry_ids, p.ministry_id])] })} className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-accent bg-accent/15' : 'border-line text-muted'}`}>{p.name}</button>;
            })}
          </div>
        </Field>
      </div>
    </Dialog>
  );
}
