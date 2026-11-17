import type { ReactNode } from "react";
import { GripVertical, Eye, EyeOff } from "lucide-react";
import type { DashboardWidgetDefinition, DashboardWidgetSize } from "@/features/dashboard/model/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = {
  widget: DashboardWidgetDefinition;
  size: DashboardWidgetSize;
  visible: boolean;
  editing: boolean;
  isDragging?: boolean;
  dragAttributes?: object;
  dragListeners?: object;
  onVisibleChange: (visible: boolean) => void;
  onSizeChange: (size: DashboardWidgetSize) => void;
  children: ReactNode;
};

export function DashboardWidgetFrame({
  widget,
  size,
  visible,
  editing,
  isDragging,
  dragAttributes,
  dragListeners,
  onVisibleChange,
  onSizeChange,
  children,
}: Props) {
  return (
    <article
      className={cn(
        "flex h-[340px] min-h-0 flex-col overflow-hidden rounded-surface border bg-card shadow-card transition",
        isDragging && "opacity-70 shadow-lg",
        editing && !visible && "opacity-60",
      )}
    >
      <header className="flex items-start justify-between gap-3 border-b px-3 py-3">
        <div className="flex min-w-0 items-start gap-2">
          {editing ? (
            <button
              type="button"
              className="mt-0.5 inline-flex h-11 w-11 shrink-0 touch-none items-center justify-center rounded-control text-muted-foreground transition hover:bg-muted hover:text-foreground lg:h-[30px] lg:w-[30px]"
              aria-label="Reordenar widget"
              {...dragAttributes}
              {...dragListeners}
            >
              <GripVertical className="h-4 w-4" />
            </button>
          ) : null}
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{widget.title}</h2>
            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
              {widget.description}
            </p>
          </div>
        </div>

        {editing ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="shrink-0 p-0"
            onClick={() => onVisibleChange(!visible)}
            aria-label={visible ? "Ocultar widget" : "Mostrar widget"}
          >
            {visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </Button>
        ) : null}
      </header>

      {editing ? (
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          {widget.supportedSizes.map((supportedSize) => (
            <Button
              key={supportedSize}
              type="button"
              size="sm"
              variant={size === supportedSize ? "default" : "outline"}
              className="px-2 text-xs"
              onClick={() => onSizeChange(supportedSize)}
            >
              {supportedSize}
            </Button>
          ))}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto p-3 [scrollbar-gutter:stable]">
        {children}
      </div>
    </article>
  );
}
