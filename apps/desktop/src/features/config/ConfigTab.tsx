import { useState } from 'react';
import { Cloud, Lightbulb, RotateCcw, Users } from 'lucide-react';
import { ROLE_LABELS, normalizePhone, uid, type Role, type User } from '@ibm/core';
import { useAuth, useStudio } from '@ibm/data';
import { Button, Card, Dialog, Field, Input, IntegrationsSettings, PastorPanel, SectionTitle, Select, TeamPanel, useAccess } from '@ibm/ui';
import { isTauri } from '../../lib/platform';
import { TeraboxCard } from './TeraboxCard';


export function ConfigTab() {
  const s = useStudio((x) => x);
  const [editing, setEditing] = useState<User | null>(null);
  const authStatus = useAuth((a) => a.status);
  const access = useAccess();
  const dmx = s.settings.dmx;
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
  const icon = (i: React.ReactNode) => <span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: 'color-mix(in oklab, var(--tab) 18%, transparent)', color: 'var(--tab)' }}>{i}</span>;
  const conexoes = (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <IntegrationsSettings />
      <TeraboxCard />
    </div>
  );
  const sistema = (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card className="anim-enter space-y-3 p-5">
        <SectionTitle><span className="flex items-center gap-2 text-sm font-bold">{icon(<Lightbulb size={15} />)}Saída DMX</span></SectionTitle>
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
      <Card className="anim-enter space-y-2 p-5">
        <SectionTitle><span className="flex items-center gap-2 text-sm font-bold">{icon(<Cloud size={15} />)}Nuvem</span></SectionTitle>
        <p className="text-sm">{authStatus === 'signed_in' ? 'Conectado à nuvem da igreja.' : 'Modo demonstração (dados só neste computador).'}</p>
        {authStatus === 'signed_in' && <p className="text-xs text-muted">{s.outbox.length ? `${s.outbox.length} alteração(ões) aguardando envio.` : 'Tudo sincronizado.'}</p>}
        {authStatus === 'demo' && <Button variant="danger" onClick={() => { if (confirm('Restaurar os dados de demonstração?')) s.resetDemo(); }}><RotateCcw size={14} /> Restaurar dados de demonstração</Button>}
      </Card>
    </div>
  );
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-4 p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="text-2xl font-bold">Configurações</h1><p className="text-sm text-muted">Painel da igreja, equipe, conexões e aparelhos. Só o Pastor e o Administrador veem esta tela inteira.</p></div>
          <Button size="sm" onClick={() => setEditing({ id: uid('usr'), name: '', email: '', whatsapp_phone: '', role: 'volunteer', ministry_ids: [], position_ids: [], status: 'active', created_at: new Date().toISOString() })}><Users size={14} /> Cadastrar pessoa</Button>
        </div>
        <PastorPanel extraTabs={[
          { value: 'conexoes', label: 'Conexões', content: conexoes },
          { value: 'sistema', label: 'Aparelhos', content: sistema },
        ]} />
      </div>
      {editing && <UserEditor user={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function UserEditor({ user, onClose }: { user: User; onClose: () => void }) {
  const s = useStudio((x) => x);
  const [d, setD] = useState(user);
  const valid = d.name.trim() && /\S+@\S+\.\S+/.test(d.email) && (!d.whatsapp_phone || normalizePhone(d.whatsapp_phone).length >= 12);
  return (
    <Dialog open onClose={onClose} title={user.name ? 'Editar usuário' : 'Novo usuário'}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!valid} onClick={() => { s.upsert('users', { ...d, whatsapp_phone: normalizePhone(d.whatsapp_phone) }); onClose(); }}>Salvar</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nome" className="col-span-2"><Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
        <Field label="E-mail" hint="O mesmo e-mail com que a pessoa vai entrar (libera o acesso)"><Input type="email" value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} /></Field>
        <Field label="Telefone (opcional, com DDI/DDD)"><Input value={d.whatsapp_phone} onChange={(e) => setD({ ...d, whatsapp_phone: e.target.value })} placeholder="55 22 99999-0000" /></Field>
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
