import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Form, FormCharCount, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { WORK_ORDER_SERVICE_LIMITS } from "@/features/workOrderServices/model/limits";
import { serviceNoteSchema, type ServiceNoteValues } from "@/features/workOrderServices/model/service-form-schema";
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
  const [syncedNote, setSyncedNote] = useState(note);
  const form = useForm<ServiceNoteValues>({
    resolver: zodResolver(serviceNoteSchema),
    defaultValues: { note: note ?? "" },
    mode: "onTouched",
    shouldFocusError: false,
  });
  // Si la nota cambia desde fuera (otro usuario, recarga), el campo la sigue.
  if (note !== syncedNote) {
    setSyncedNote(note);
    if (note) setOpen(true);
  }
  useEffect(() => {
    form.reset({ note: note ?? "" });
  }, [form, note]);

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

  const save = async () => {
    if (!(await form.trigger("note"))) return;
    const draft = form.getValues("note");
    const next = draft.trim() ? draft : null;
    if (next !== note) onSave(next);
  };

  return (
    <Form {...form}>
      <FormField
        name="note"
        render={({ field }) => (
          <FormItem>
            <FormControl>
              <Textarea
                {...field}
                className="min-h-16 resize-y"
                placeholder="Nota del servicio"
                aria-label="Nota del servicio"
                maxLength={WORK_ORDER_SERVICE_LIMITS.note}
                onBlur={() => {
                  field.onBlur();
                  void save();
                }}
              />
            </FormControl>
            <div className="flex items-start gap-2 empty:hidden">
              <FormMessage className="min-w-0 flex-1" />
              <FormCharCount max={WORK_ORDER_SERVICE_LIMITS.note} className="ml-auto" />
            </div>
          </FormItem>
        )}
      />
    </Form>
  );
}
