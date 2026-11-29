import { useState } from 'react';
import type { Collaborator } from '../../types/farm';
import userIcon from '../../assets/user.svg';
import { AddButton, Field, IconImg } from './ui';

// Third parties' contacts, visible to the owner only (§4). Phase 1 keeps
// additions local; phase 5 wires the /collaborators routes.
export default function CollaboratorList({ items }: { items: Collaborator[] }) {
  const [rows, setRows] = useState(items);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: '', phone: '', role: '' });

  const save = () => {
    if (!draft.name.trim()) return;
    setRows((r) => [...r, { id: `new-${Date.now()}`, name: draft.name.trim(), phoneE164: draft.phone || null, role: draft.role || null, note: null }]);
    setDraft({ name: '', phone: '', role: '' });
    setAdding(false);
  };

  return (
    <div className="flex flex-col gap-3">
      {rows.length === 0 && <p className="text-base text-rg-muted">Aún no tienes colaboradores guardados.</p>}
      <ul className="flex flex-col gap-2">
        {rows.map((c) => (
          <li key={c.id} className="hud-panel p-3 flex items-center gap-3">
            <IconImg src={userIcon} alt="" size={36} />
            <div className="min-w-0 flex-1">
              <div className="text-base text-rg-text truncate">{c.name}</div>
              <div className="text-sm text-rg-muted truncate">{[c.role, c.note].filter(Boolean).join(' · ') || 'Sin rol'}</div>
            </div>
            {c.phoneE164 && (
              <a href={`tel:${c.phoneE164}`} className="neon-btn neon-btn-ghost min-h-[44px] text-xs">LLAMAR</a>
            )}
          </li>
        ))}
      </ul>

      {adding ? (
        <div className="hud-panel p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 fade-in">
          <Field label="Nombre"><input className="rg-input farm-field" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
          <Field label="Teléfono"><input inputMode="tel" className="rg-input farm-field" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></Field>
          <Field label="Rol" hint="tractorista, regador, proveedor…"><input className="rg-input farm-field" value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value })} /></Field>
          <div className="sm:col-span-3 flex gap-2 justify-end">
            <button type="button" className="neon-btn neon-btn-ghost min-h-[44px] text-xs" onClick={() => setAdding(false)}>CANCELAR</button>
            <button type="button" className="neon-btn min-h-[44px] text-xs" onClick={save}>GUARDAR</button>
          </div>
        </div>
      ) : (
        <AddButton label="Agregar colaborador" onClick={() => setAdding(true)} className="self-start" />
      )}
      <p className="text-sm text-rg-muted">Solo tú ves estos contactos. OryzaMind nunca los usa para escribirles.</p>
    </div>
  );
}
