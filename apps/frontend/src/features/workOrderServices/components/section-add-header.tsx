import type { ReactNode } from "react";
import { AddButton } from "@/shared/ui/add-button";
import { useIsMobile } from "@/shared/hooks/use-is-mobile";

/**
 * Cabecera de sección sin líneas (M.O. o material): icono, título y botón de añadir, en la misma caja
 * que Fichajes e Inspecciones (`rounded-xl border bg-card p-2`). Facturada: sin botón.
 */
export function SectionAddHeader({
  icon,
  title,
  addLabel,
  addLabelCompact,
  readOnly,
  onAdd,
}: {
  icon: ReactNode;
  title: string;
  addLabel: string;
  addLabelCompact: string;
  readOnly: boolean;
  onAdd: () => void;
}) {
  const isMobile = useIsMobile();
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border bg-card p-2">
      <div className="flex min-w-0 items-center gap-2 text-primary">
        {icon}
        <p className="truncate text-sm font-semibold text-foreground">{title}</p>
      </div>
      {readOnly ? null : (
        <AddButton aria-label={addLabel} onClick={onAdd}>
          {isMobile ? addLabelCompact : addLabel}
        </AddButton>
      )}
    </div>
  );
}
