import type { ComponentProps } from "react";
import { numericInputClassName } from "@/features/workOrderServices/lib/line-field-styles";
import { cn } from "@/lib/utils";

/** Campo numérico en línea con su unidad a la derecha («%», «€», «€/h»). */
export function SuffixInput({
  suffix,
  className,
  ...props
}: ComponentProps<"input"> & { suffix: string }) {
  return (
    <div className="relative">
      <input
        type="number"
        inputMode="decimal"
        {...props}
        className={cn(numericInputClassName, suffix.length > 1 ? "pr-9" : "pr-5", className)}
      />
      <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
        {suffix}
      </span>
    </div>
  );
}
