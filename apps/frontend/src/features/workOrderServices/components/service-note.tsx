import { useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { useWorkOrderReadOnly } from "@/features/workOrders/model/work-order-read-only-context";
import { AddButton } from "@/shared/ui/add-button";

/** Nota del servicio: texto en una OT facturada, «Añadir nota» si no hay y campo con guardado al salir si la hay. */
export function ServiceNote({
  note,
  onSave,
}: {
  note: string | null;
  onSave: (note: string | null) => void;
}) {
  const readOnly = useWorkOrderReadOnly();
  const [open, setOpen] = useState(Boolean(note));
  const [draft, setDraft] = useState(note ?? "");
  // Si la nota cambia desde fuera (otro usuario, recarga), el campo la sigue.
  const [syncedNote, setSyncedNote] = useState(note);
  if (note !== syncedNote) {
    setSyncedNote(note);
    setDraft(note ?? "");
    if (note) setOpen(true);
  }

  if (readOnly) {
    return note ? (
      <p className="whitespace-pre-wrap rounded-surface border bg-muted/20 px-3 py-2 text-sm text-foreground">
        {note}
      </p>
    ) : null;
  }

  if (!open) {
    return (
      <div>
        <AddButton onClick={() => setOpen(true)}>Añadir nota</AddButton>
      </div>
    );
  }

  return (
    <Textarea
      className="min-h-16 resize-y"
      placeholder="Nota del servicio"
      aria-label="Nota del servicio"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        const next = draft.trim() ? draft : null;
        if (next !== note) onSave(next);
      }}
    />
  );
}
