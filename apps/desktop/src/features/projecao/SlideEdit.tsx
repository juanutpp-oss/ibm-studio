import { useState } from 'react';
import type { LyricSlide } from '@ibm/core';
import { Button, Dialog, Field, Input, Textarea } from '@ibm/ui';

/** Editar (ou criar) um slide da letra: nome da parte + texto. Linhas "--assim--" viram comentário no telão. */
export function SlideEditDialog({ initial, title, onSave, onClose }: { initial: LyricSlide; title: string; onSave: (s: LyricSlide) => void; onClose: () => void }) {
  const [label, setLabel] = useState(initial.label);
  const [text, setText] = useState(initial.text);
  return (
    <Dialog open onClose={onClose} title={title} className="max-w-lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!text.trim()} onClick={() => onSave({ label: label.trim() || 'Slide', text: text.replace(/\s+$/g, '') })}>Salvar slide</Button></>}>
      <div className="space-y-3">
        <Field label="Parte (ex.: Verso 1, Refrão, Ponte)"><Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} /></Field>
        <Field label="Texto do slide" hint="Uma linha por linha do telão. Para um comentário (ex.: instrução para a banda), comece a linha com // (ex.: // Só voz) ou escreva entre traços: --Só voz--. Linhas só de acordes também ficam só para a equipe">
          <Textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} autoFocus className="font-medium" />
        </Field>
      </div>
    </Dialog>
  );
}
