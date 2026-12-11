import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
} from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  Check,
  Clock3,
  ClipboardCheck,
  EllipsisVertical,
  Package,
  Pencil,
  Plus,
  Wrench,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/features/auth/model/auth-store";
import { useDefaultLaborRate } from "@/features/settings/hooks/use-labor-defaults";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { SaveServiceAsTemplateDialog } from "@/features/serviceTemplates/components/save-service-as-template-dialog";
import {
  applyInspectionTemplateToServiceRequest,
  getWorkOrderInspectionsRequest,
  unlinkServiceInspectionRequest,
} from "@/features/workOrderInspections/api/work-order-inspections-api";
import { ApplyInspectionTemplateDialog } from "@/features/workOrderInspections/components/apply-inspection-template-dialog";
import { StartTimerModal } from "@/features/timeEntries/components/start-timer-modal";
import { ServiceTimeEntriesSection } from "@/features/timeEntries/components/service-time-entries-section";
import {
  createWorkOrderServiceLaborRequest,
  deleteWorkOrderServiceLaborRequest,
  getWorkOrderServiceLaborsRequest,
  reorderWorkOrderServiceLaborsRequest,
  updateWorkOrderServiceLaborRequest,
  updateWorkOrderServiceRequest,
} from "@/features/workOrderServices/api/work-order-services-api";
import { InlineMultilineTextField } from "@/features/workOrderServices/components/inline-multiline-text-field";
import { MaterialLookupInput } from "@/features/workOrderServices/components/material-lookup-input";
import { ReorderableEditableTable } from "@/features/workOrderServices/components/reorderable-editable-table";
import type { WorkflowTagColorKey } from "@/features/workflow/model/types";
import type {
  UpdateWorkOrderServiceLaborDto,
  WorkOrderService,
  WorkOrderServiceLabor,
} from "@/features/workOrderServices/model/types";
import {
  createWorkOrderPartRequest,
  deleteWorkOrderPartRequest,
  reorderWorkOrderPartsRequest,
  updateWorkOrderPartRequest,
} from "@/features/workOrderParts/api/work-order-parts-api";
import type {
  UpdateWorkOrderPartDto,
  WorkOrderPart,
} from "@/features/workOrderParts/model/types";
import type { WorkOrderInspection } from "@/features/workOrderInspections/model/types";
import { queryClient } from "@/shared/api/query-client";
import { queryKeys } from "@/shared/api/query-keys";
import { formatCurrency, formatDecimal } from "@/shared/lib/format";
import { numberInputNoSpinnerClassName } from "@/shared/lib/input-styles";
import { useAppAlert } from "@/shared/ui/use-app-alert";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/shared/hooks/use-is-mobile";
import { DEFAULT_LABOR_NAME } from "@/features/workOrderServices/lib/labor-defaults";
import {
  calculateDiscountAmountFromPercent,
  calculateGrossFromNet,
  calculateLaborNetSubtotal,
  calculatePartNetSubtotal,
  calculatePricingTotals,
  toFiniteNumber,
} from "@/features/workOrders/lib/work-order-pricing";
import {
  DesktopPricingTotals,
  MobilePricingTotals,
} from "@/features/workOrders/components/work-order-pricing-summary";
import { DurationInput } from "@/shared/ui/duration-input";
import { useWorkOrderReadOnly } from "@/features/workOrders/model/work-order-read-only-context";
import {
  laborReadOnlyCells,
  partReadOnlyCells,
} from "@/features/workOrderServices/components/service-card-read-only-cells";

type Props = {
  workOrderId: string;
  service: WorkOrderService;
  parts: WorkOrderPart[];
  defaultExpanded?: boolean;
  autofocusTitle?: boolean;
  dragHandleProps?: HTMLAttributes<HTMLButtonElement>;
  isDragging?: boolean;
  onEditService: (service: WorkOrderService) => void;
  onDeleteService: (service: WorkOrderService) => void;
  onEditLabor: (
    service: WorkOrderService,
    labor?: WorkOrderServiceLabor | null,
  ) => void;
  onEditPart: (part: WorkOrderPart) => void;
  onCreatePart: (serviceId: string) => void;
  taxPercent?: string | number | null;
};

type LaborDraft = {
  id: string;
  name: string;
  tagsText: string;
  tagColors: Record<string, WorkflowTagColorKey>;
  status: WorkOrderServiceLabor["status"];
  billedMinutes: string;
  rateSnapshot: string;
  discountPercent: string;
};

type PartDraft = {
  id: string;
  nameSnapshot: string;
  referenceSnapshot: string;
  inventoryItemId: string | null;
  tagsText: string;
  tagColors: Record<string, WorkflowTagColorKey>;
  quantity: string;
  unitPriceSnapshot: string;
  discountPercent: string;
  saleUnitPriceSnapshot?: string | null;
  saleDiscountPercent?: string | null;
};

function inlineInputClassName() {
  return "h-8 w-full rounded-md border border-transparent bg-transparent px-2 text-sm hover:border-border focus:border-primary focus:bg-white focus:outline-none";
}

function textCellClassName() {
  return "min-h-8 w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm leading-tight whitespace-normal break-words hover:border-border focus:border-primary focus:bg-white focus:outline-none";
}

function numericInputClassName() {
  return `h-8 w-full rounded-md border border-transparent bg-transparent px-1 text-right text-xs hover:border-border focus:border-primary focus:bg-white focus:outline-none ${numberInputNoSpinnerClassName}`;
}

function parseTags(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((value, index, list) => list.indexOf(value) === index);
}

function newDraftId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function calculateLaborSubtotal({
  billedMinutes,
  rateSnapshot,
  discountPercent,
}: {
  billedMinutes: string | number | null | undefined;
  rateSnapshot: string | number | null | undefined;
  discountPercent: string | number | null | undefined;
}) {
  return calculateLaborNetSubtotal({
    billedMinutes,
    hourlyRate: rateSnapshot,
    discountPercent,
  });
}

function calculatePartSubtotal({
  quantity,
  unitPriceSnapshot,
  discountPercent,
}: {
  quantity: string | number | null | undefined;
  unitPriceSnapshot: string | number | null | undefined;
  discountPercent: string | number | null | undefined;
}) {
  return calculatePartNetSubtotal({
    quantity,
    unitPrice: unitPriceSnapshot,
    discountPercent,
  });
}

function getPartUnitPrice(part: WorkOrderPart) {
  return part.saleUnitPriceSnapshot ?? part.unitPriceSnapshot;
}

function getPartDiscountPercent(part: WorkOrderPart) {
  return part.saleDiscountPercent;
}

const SERVICE_STATUS_OPTIONS: Array<{
  value: WorkOrderService["status"];
  label: string;
  icon: typeof Pencil;
  className: string;
}> = [
  { value: "DRAFT", label: "Borrador", icon: Pencil, className: "text-slate-600 bg-slate-50" },
  { value: "IN_PROGRESS", label: "En curso", icon: Clock3, className: "text-blue-700 bg-blue-50" },
  { value: "DONE", label: "Completado", icon: Check, className: "text-emerald-700 bg-emerald-50" },
  { value: "CANCELLED", label: "Cancelado", icon: X, className: "text-rose-700 bg-rose-50" },
];

export function ServiceCard({
  workOrderId,
  service,
  parts,
  defaultExpanded,
  autofocusTitle,
  dragHandleProps,
  isDragging,
  onEditService,
  onDeleteService,
  onEditLabor,
  onEditPart,
  onCreatePart,
  taxPercent = 0,
}: Props) {
  const isMobile = useIsMobile();
  const readOnly = useWorkOrderReadOnly();
  const { user } = useAuth();
  const { confirm } = useAppAlert();
  const [expanded, setExpanded] = useState(Boolean(defaultExpanded));
  const [isSaveTemplateOpen, setIsSaveTemplateOpen] = useState(false);
  const [isInspectionPickerOpen, setIsInspectionPickerOpen] = useState(false);
  const [inspectionsOpen, setInspectionsOpen] = useState(true);
  const [isEditingName, setIsEditingName] = useState(
    Boolean(autofocusTitle) || service.name === "Nuevo servicio",
  );
  const [isNameHoverPreview, setIsNameHoverPreview] = useState(false);
  const [nameDraft, setNameDraft] = useState(service.name);
  const [noteOpen, setNoteOpen] = useState(Boolean(service.note));
  const [noteDraft, setNoteDraft] = useState(service.note ?? "");
  const [draftLabors, setDraftLabors] = useState<LaborDraft[]>([]);
  // Último estado de las líneas nuevas de M.O. y las que se están guardando: una línea se guarda una
  // sola vez aunque se confirme el nombre y el tiempo seguidos (T-0054).
  const draftLaborsRef = useRef<LaborDraft[]>(draftLabors);
  draftLaborsRef.current = draftLabors;
  const committingLaborDraftIds = useRef(new Set<string>());
  // Sube al rechazar un tiempo vacío en una línea guardada: remonta el campo con su valor.
  const [laborTimeResets, setLaborTimeResets] = useState(0);
  const [draftParts, setDraftParts] = useState<PartDraft[]>([]);
  const [isStartTimerOpen, setIsStartTimerOpen] = useState(false);
  const [pendingFocusLaborDraftId, setPendingFocusLaborDraftId] = useState<
    string | null
  >(null);
  const nameInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setExpanded(Boolean(defaultExpanded));
  }, [defaultExpanded]);

  useEffect(() => {
    setNameDraft(service.name);
  }, [service.name]);

  useEffect(() => {
    setNoteDraft(service.note ?? "");
    if (service.note) setNoteOpen(true);
  }, [service.note]);

  useEffect(() => {
    if (!autofocusTitle) return;
    setIsEditingName(true);
  }, [autofocusTitle]);

  useEffect(() => {
    if (!isEditingName) return;
    nameInputRef.current?.focus({ preventScroll: true });
    nameInputRef.current?.select();
  }, [isEditingName]);

  useLayoutEffect(() => {
    const node = nameInputRef.current;
    if (!node) return;
    node.style.height = "0px";
    node.style.height = `${Math.max(node.scrollHeight, 36)}px`;
  }, [isEditingName, isNameHoverPreview, nameDraft]);

  useEffect(() => {
    if (!pendingFocusLaborDraftId) return;
    const frame = window.requestAnimationFrame(() =>
      setPendingFocusLaborDraftId(null),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [pendingFocusLaborDraftId]);

  const defaultLaborRate = useDefaultLaborRate();
  const laborsQuery = useQuery({
    queryKey: queryKeys.workOrderServiceLabors(workOrderId, service.id),
    queryFn: () => getWorkOrderServiceLaborsRequest(workOrderId, service.id),
    enabled: expanded,
  });

  const inspectionsQuery = useQuery({
    queryKey: queryKeys.workOrderInspections(workOrderId),
    queryFn: () => getWorkOrderInspectionsRequest(workOrderId),
    enabled: expanded,
  });

  const servicePatchMutation = useMutation({
    mutationFn: (payload: Partial<WorkOrderService>) =>
      updateWorkOrderServiceRequest(workOrderId, service.id, payload),
    onMutate: async (payload) => {
      const key = queryKeys.workOrderServices(workOrderId);
      const previous = queryClient.getQueryData<WorkOrderService[]>(key);
      queryClient.setQueryData<WorkOrderService[]>(key, (current = []) =>
        current.map((item) =>
          item.id === service.id ? { ...item, ...payload } : item,
        ),
      );
      return { previous, key };
    },
    onError: (_error, _payload, context) => {
      if (context?.previous)
        queryClient.setQueryData(context.key, context.previous);
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderServices(workOrderId),
      });
    },
  });

  const laborCreateMutation = useMutation({
    mutationFn: (payload: Omit<LaborDraft, "id">) =>
      createWorkOrderServiceLaborRequest(workOrderId, service.id, {
        name: payload.name,
        tags: parseTags(payload.tagsText),
        tagColors: payload.tagColors,
        status: payload.status,
        billedMinutes: payload.billedMinutes
          ? Number(payload.billedMinutes)
          : null,
        rateSnapshot: payload.rateSnapshot || null,
        discountPercent: payload.discountPercent || null,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderServiceLabors(workOrderId, service.id),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderServices(workOrderId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderDetail(workOrderId),
        }),
      ]);
    },
  });

  const laborPatchMutation = useMutation({
    mutationFn: ({
      laborId,
      payload,
    }: {
      laborId: string;
      payload: UpdateWorkOrderServiceLaborDto;
    }) =>
      updateWorkOrderServiceLaborRequest(
        workOrderId,
        service.id,
        laborId,
        payload,
      ),
    onMutate: async ({ laborId, payload }) => {
      const key = queryKeys.workOrderServiceLabors(workOrderId, service.id);
      const previous = queryClient.getQueryData<WorkOrderServiceLabor[]>(key);
      queryClient.setQueryData<WorkOrderServiceLabor[]>(key, (current = []) =>
        current.map((labor) => {
          if (labor.id !== laborId) return labor;
          const next = { ...labor, ...payload };
          return {
            ...next,
            subtotalSnapshot: calculateLaborSubtotal({
              billedMinutes: next.billedMinutes,
              rateSnapshot: next.rateSnapshot,
              discountPercent: next.discountPercent,
            }),
          };
        }),
      );
      return { key, previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous)
        queryClient.setQueryData(context.key, context.previous);
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderServiceLabors(workOrderId, service.id),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderServices(workOrderId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderDetail(workOrderId),
        }),
      ]);
    },
  });

  const deleteLaborMutation = useMutation({
    mutationFn: (laborId: string) =>
      deleteWorkOrderServiceLaborRequest(workOrderId, service.id, laborId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderServiceLabors(workOrderId, service.id),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderServices(workOrderId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderDetail(workOrderId),
        }),
      ]);
    },
  });

  const reorderLaborsMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      reorderWorkOrderServiceLaborsRequest(workOrderId, service.id, {
        orderedIds,
      }),
    onMutate: async (orderedIds) => {
      const key = queryKeys.workOrderServiceLabors(workOrderId, service.id);
      const previous = queryClient.getQueryData<WorkOrderServiceLabor[]>(key);
      queryClient.setQueryData<WorkOrderServiceLabor[]>(key, (current = []) => {
        const map = new Map(current.map((item) => [item.id, item]));
        return orderedIds
          .map((id, index) => {
            const value = map.get(id);
            if (!value) return null;
            return { ...value, position: index };
          })
          .filter((value): value is WorkOrderServiceLabor => Boolean(value));
      });
      return { key, previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous)
        queryClient.setQueryData(context.key, context.previous);
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderServiceLabors(workOrderId, service.id),
      });
    },
  });

  const partCreateMutation = useMutation({
    mutationFn: (payload: Omit<PartDraft, "id">) =>
      createWorkOrderPartRequest(workOrderId, {
        serviceId: service.id,
        inventoryItemId: payload.inventoryItemId,
        nameSnapshot: payload.nameSnapshot,
        referenceSnapshot: payload.referenceSnapshot || null,
        tags: parseTags(payload.tagsText),
        tagColors: payload.tagColors,
        quantity: payload.quantity || "1",
        unitPriceSnapshot: payload.unitPriceSnapshot || null,
        saleUnitPriceSnapshot: payload.unitPriceSnapshot || null,
        saleDiscountPercent: payload.discountPercent || null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderParts(workOrderId),
      });
    },
  });

  const partPatchMutation = useMutation({
    mutationFn: ({
      partId,
      payload,
    }: {
      partId: string;
      payload: UpdateWorkOrderPartDto;
    }) => updateWorkOrderPartRequest(workOrderId, partId, payload),
    onMutate: async ({ partId, payload }) => {
      const key = queryKeys.workOrderParts(workOrderId);
      const previous = queryClient.getQueryData<WorkOrderPart[]>(key);
      queryClient.setQueryData<WorkOrderPart[]>(key, (current = []) =>
        current.map((part) => {
          if (part.id !== partId) return part;
          const next = { ...part, ...payload };
          return {
            ...next,
            subtotalSnapshot: calculatePartSubtotal({
              quantity: next.quantity,
              unitPriceSnapshot:
                next.saleUnitPriceSnapshot ?? next.unitPriceSnapshot,
              discountPercent: next.saleDiscountPercent,
            }),
          };
        }),
      );
      return { key, previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous)
        queryClient.setQueryData(context.key, context.previous);
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderParts(workOrderId),
      });
    },
  });

  const partDeleteMutation = useMutation({
    mutationFn: (partId: string) =>
      deleteWorkOrderPartRequest(workOrderId, partId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderParts(workOrderId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.workOrderServices(workOrderId),
        }),
      ]);
    },
  });

  const reorderPartsMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      reorderWorkOrderPartsRequest(workOrderId, {
        serviceId: service.id,
        orderedIds,
      }),
    onMutate: async (orderedIds) => {
      const key = queryKeys.workOrderParts(workOrderId);
      const previous = queryClient.getQueryData<WorkOrderPart[]>(key);
      queryClient.setQueryData<WorkOrderPart[]>(key, (current = []) => {
        const scoped = current.filter((part) => part.serviceId === service.id);
        const scopedMap = new Map(scoped.map((item) => [item.id, item]));
        const reordered = orderedIds
          .map((id, index) => {
            const value = scopedMap.get(id);
            if (!value) return null;
            return { ...value, position: index };
          })
          .filter((value): value is WorkOrderPart => Boolean(value));
        const outside = current.filter((part) => part.serviceId !== service.id);
        return [...outside, ...reordered];
      });
      return { key, previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous)
        queryClient.setQueryData(context.key, context.previous);
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderParts(workOrderId),
      });
    },
  });

  const applyInspectionMutation = useMutation({
    mutationFn: (templateId: string) =>
      applyInspectionTemplateToServiceRequest(
        workOrderId,
        service.id,
        templateId,
      ),
    onSuccess: async () => {
      setIsInspectionPickerOpen(false);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderInspections(workOrderId),
      });
    },
  });

  const unlinkInspectionMutation = useMutation({
    mutationFn: (inspectionId: string) =>
      unlinkServiceInspectionRequest(workOrderId, service.id, inspectionId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderInspections(workOrderId),
      });
    },
  });

  const serviceParts = useMemo(
    () =>
      parts
        .filter((part) => part.serviceId === service.id)
        .sort(
          (a, b) =>
            (a.position ?? 0) - (b.position ?? 0) ||
            a.createdAt.localeCompare(b.createdAt),
        ),
    [parts, service.id],
  );

  const labors = useMemo(
    () =>
      (laborsQuery.data ?? [])
        .slice()
        .sort(
          (a, b) =>
            (a.position ?? 0) - (b.position ?? 0) ||
            a.createdAt.localeCompare(b.createdAt),
        ),
    [laborsQuery.data],
  );

  const linkedInspections = useMemo(
    () =>
      (inspectionsQuery.data ?? []).filter((inspection) =>
        inspection.linkedServices.some(
          (linkedService) => linkedService.id === service.id,
        ),
      ),
    [inspectionsQuery.data, service.id],
  );

  const laborTotals = useMemo(() => {
    const persistedLines = labors.map((labor) => {
      const base =
        (toFiniteNumber(labor.billedMinutes) / 60) *
        toFiniteNumber(labor.rateSnapshot);
      return {
        subtotal: labor.subtotalSnapshot,
        discount:
          labor.discountAmount ??
          calculateDiscountAmountFromPercent(base, labor.discountPercent),
      };
    });
    // Una línea nueva cuenta en los totales cuando tiene tiempo (entonces se guarda).
    const draftLines = draftLabors
      .filter((draft) => Number(draft.billedMinutes) > 0)
      .map((draft) => {
        const base =
          (toFiniteNumber(draft.billedMinutes) / 60) *
          toFiniteNumber(draft.rateSnapshot);
        const subtotal = calculateLaborSubtotal(draft);
        return { subtotal, discount: Math.max(0, base - subtotal) };
      });

    return calculatePricingTotals(
      [...persistedLines, ...draftLines],
      taxPercent,
    );
  }, [draftLabors, labors, taxPercent]);

  const partTotals = useMemo(() => {
    const persistedLines = serviceParts.map((part) => {
      const base =
        toFiniteNumber(part.quantity) * toFiniteNumber(getPartUnitPrice(part));
      return {
        subtotal: part.subtotalSnapshot,
        discount:
          part.saleDiscountAmount ??
          part.discountAmount ??
          Math.max(0, base - toFiniteNumber(part.subtotalSnapshot)),
      };
    });
    const draftLines = draftParts
      .filter((draft) => draft.nameSnapshot.trim())
      .map((draft) => {
        const base =
          toFiniteNumber(draft.quantity) *
          toFiniteNumber(draft.unitPriceSnapshot);
        const subtotal = calculatePartSubtotal(draft);
        return { subtotal, discount: Math.max(0, base - subtotal) };
      });

    return calculatePricingTotals(
      [...persistedLines, ...draftLines],
      taxPercent,
    );
  }, [draftParts, serviceParts, taxPercent]);

  async function handleCommitServiceName() {
    const value = nameDraft.trim();
    if (!value || value === service.name) {
      setNameDraft(service.name);
      setIsEditingName(false);
      setIsNameHoverPreview(false);
      return;
    }
    await servicePatchMutation.mutateAsync({ name: value });
    setIsEditingName(false);
    setIsNameHoverPreview(false);
  }

  function addLaborDraft() {
    const draftId = newDraftId("labor");
    setDraftLabors((prev) => [
      ...prev,
      {
        id: draftId,
        name: DEFAULT_LABOR_NAME,
        tagsText: "",
        tagColors: {},
        status: "PENDING",
        billedMinutes: "",
        rateSnapshot: defaultLaborRate ?? "",
        discountPercent: "",
      },
    ]);
    setPendingFocusLaborDraftId(draftId);
  }

  /**
   * Guarda una línea nueva de M.O. al confirmar su nombre o su tiempo, siempre que tenga tiempo.
   * Sin nombre se guarda como «Mano de obra». Lo que se escriba en la línea mientras se guarda se
   * aplica después, para no perderlo.
   */
  async function commitLaborDraft(draftId: string) {
    if (committingLaborDraftIds.current.has(draftId)) return;
    const draft = draftLaborsRef.current.find((item) => item.id === draftId);
    if (!draft) return;
    // Sin tiempo la M.O. no sirve: la línea sigue como borrador hasta que lo tenga (T-0054).
    if (!(Number(draft.billedMinutes) > 0)) return;

    committingLaborDraftIds.current.add(draftId);
    try {
      const sent = {
        name: draft.name.trim() || DEFAULT_LABOR_NAME,
        billedMinutes: draft.billedMinutes,
        rateSnapshot: draft.rateSnapshot,
        discountPercent: draft.discountPercent,
      };
      const created = await laborCreateMutation.mutateAsync({
        ...sent,
        tagsText: draft.tagsText,
        tagColors: draft.tagColors,
        status: draft.status,
      });

      const latest = draftLaborsRef.current.find((item) => item.id === draftId);
      if (latest && created?.id) {
        const payload: UpdateWorkOrderServiceLaborDto = {};
        const latestName = latest.name.trim() || DEFAULT_LABOR_NAME;
        if (latestName !== sent.name) payload.name = latestName;
        if (latest.billedMinutes !== sent.billedMinutes)
          payload.billedMinutes = latest.billedMinutes
            ? Number(latest.billedMinutes)
            : null;
        if (latest.rateSnapshot !== sent.rateSnapshot)
          payload.rateSnapshot = latest.rateSnapshot || null;
        if (latest.discountPercent !== sent.discountPercent)
          payload.discountPercent = latest.discountPercent || null;
        if (Object.keys(payload).length > 0) {
          await laborPatchMutation.mutateAsync({ laborId: created.id, payload });
        }
      }
      setDraftLabors((prev) => prev.filter((item) => item.id !== draftId));
    } finally {
      committingLaborDraftIds.current.delete(draftId);
    }
  }

  function addPartDraft() {
    setDraftParts((prev) => [
      ...prev,
      {
        id: newDraftId("part"),
        nameSnapshot: "",
        referenceSnapshot: "",
        inventoryItemId: null,
        tagsText: "",
        tagColors: {},
        quantity: "1",
        unitPriceSnapshot: "",
        discountPercent: "0",
      },
    ]);
  }

  async function commitPartDraft(draftId: string) {
    const draft = draftParts.find((item) => item.id === draftId);
    if (!draft) return;
    if (!draft.nameSnapshot.trim()) return;

    await partCreateMutation.mutateAsync({
      nameSnapshot: draft.nameSnapshot.trim(),
      referenceSnapshot: draft.referenceSnapshot,
      inventoryItemId: draft.inventoryItemId,
      tagsText: draft.tagsText,
      tagColors: draft.tagColors,
      quantity: draft.quantity,
      unitPriceSnapshot: draft.unitPriceSnapshot,
      saleUnitPriceSnapshot: draft.unitPriceSnapshot || null,
      discountPercent: draft.discountPercent,
      saleDiscountPercent: draft.discountPercent || null,
    });
    setDraftParts((prev) => prev.filter((item) => item.id !== draftId));
  }

  const laborRows = [
    ...labors.map((labor) => readOnly ? { id: labor.id, cells: laborReadOnlyCells(labor, taxPercent) } : ({
      id: labor.id,
      onEdit: () => onEditLabor(service, labor),
      onDelete: async () => {
        const shouldDelete = await confirm({
          tone: "danger",
          title: "Eliminar M.O.",
          description: `¿Eliminar M.O. "${labor.name}"?`,
          confirmAction: { label: "Eliminar", variant: "destructive" },
        });
        if (!shouldDelete) return;
        deleteLaborMutation.mutate(labor.id);
      },
      cells: [
        <InlineMultilineTextField
          key="name"
          value={labor.name}
          className={textCellClassName()}
          onCommit={(value) => {
            const next = value.trim();
            if (!next || next === labor.name) return;
            laborPatchMutation.mutate({
              laborId: labor.id,
              payload: { name: next },
            });
          }}
        />,
        <DurationInput
          key={`hours-${laborTimeResets}`}
          variant="table-clock"
          value={labor.billedMinutes}
          onCommit={(billedMinutes) => {
            // Una M.O. guardada no se queda sin tiempo: se vuelve al valor anterior (T-0054).
            if (!(Number(billedMinutes) > 0)) {
              setLaborTimeResets((count) => count + 1);
              return;
            }
            if (billedMinutes === labor.billedMinutes) return;
            laborPatchMutation.mutate({
              laborId: labor.id,
              payload: {
                billedMinutes,
                subtotalSnapshot: calculateLaborSubtotal({
                  billedMinutes,
                  rateSnapshot: labor.rateSnapshot,
                  discountPercent: labor.discountPercent,
                }),
              },
            });
          }}
        />,
        <input
          key="rate"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          defaultValue={
            labor.rateSnapshot != null ? String(labor.rateSnapshot) : ""
          }
          className={numericInputClassName()}
          onBlur={(event) =>
            laborPatchMutation.mutate({
              laborId: labor.id,
              payload: {
                rateSnapshot: event.target.value || null,
                subtotalSnapshot: calculateLaborSubtotal({
                  billedMinutes: labor.billedMinutes,
                  rateSnapshot: event.target.value || null,
                  discountPercent: labor.discountPercent,
                }),
              },
            })
          }
        />,
        <input
          key="discount"
          type="number"
          inputMode="decimal"
          min={0}
          max={100}
          step="0.01"
          defaultValue={
            labor.discountPercent != null ? String(labor.discountPercent) : ""
          }
          className={numericInputClassName()}
          onBlur={(event) =>
            laborPatchMutation.mutate({
              laborId: labor.id,
              payload: {
                discountPercent: event.target.value || null,
                subtotalSnapshot: calculateLaborSubtotal({
                  billedMinutes: labor.billedMinutes,
                  rateSnapshot: labor.rateSnapshot,
                  discountPercent: event.target.value || null,
                }),
              },
            })
          }
        />,
        <span key="tax" className="block px-2 text-right text-sm tabular-nums text-foreground">
          {formatDecimal(taxPercent)} %
        </span>,
        <span key="total" className="block px-2 text-right text-sm font-medium tabular-nums text-foreground">
          {formatCurrency(calculateGrossFromNet(labor.subtotalSnapshot, taxPercent))}
        </span>,
      ],
    })),
    ...(readOnly ? [] : draftLabors).map((draft) => ({
      id: draft.id,
      onDelete: () =>
        setDraftLabors((prev) => prev.filter((item) => item.id !== draft.id)),
      cells: [
        <InlineMultilineTextField
          key="name"
          value={draft.name}
          className={textCellClassName()}
          placeholder={DEFAULT_LABOR_NAME}
          autoFocus={pendingFocusLaborDraftId === draft.id}
          selectOnFocus={pendingFocusLaborDraftId === draft.id}
          clearOnFirstInputFromSelectedValue={
            pendingFocusLaborDraftId === draft.id
          }
          onChange={(value) =>
            setDraftLabors((prev) =>
              prev.map((item) =>
                item.id === draft.id ? { ...item, name: value } : item,
              ),
            )
          }
          onCommit={() => void commitLaborDraft(draft.id)}
        />,
        <DurationInput
          key="hours"
          variant="table-clock"
          value={draft.billedMinutes}
          label={Number(draft.billedMinutes) > 0 ? "Tiempo facturado" : "Falta el tiempo"}
          className={cn(
            !(Number(draft.billedMinutes) > 0) &&
              "rounded-md ring-1 ring-warning",
          )}
          onChange={(minutes) => {
            const billedMinutes = minutes === null ? "" : String(minutes);
            // Al instante en el ref: el guardado que llegue justo después ya lo ve.
            draftLaborsRef.current = draftLaborsRef.current.map((item) =>
              item.id === draft.id ? { ...item, billedMinutes } : item,
            );
            setDraftLabors((prev) =>
              prev.map((item) =>
                item.id === draft.id ? { ...item, billedMinutes } : item,
              ),
            );
          }}
          onCommit={() => void commitLaborDraft(draft.id)}
        />,
        <input
          key="rate"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={draft.rateSnapshot}
          className={numericInputClassName()}
          onChange={(event) =>
            setDraftLabors((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? { ...item, rateSnapshot: event.target.value }
                  : item,
              ),
            )
          }
        />,
        <input
          key="discount"
          type="number"
          inputMode="decimal"
          min={0}
          max={100}
          step="0.01"
          value={draft.discountPercent}
          className={numericInputClassName()}
          onChange={(event) =>
            setDraftLabors((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? { ...item, discountPercent: event.target.value }
                  : item,
              ),
            )
          }
        />,
        <span key="tax" className="block px-2 text-right text-sm tabular-nums text-muted-foreground">
          {formatDecimal(taxPercent)} %
        </span>,
        <span key="total" className="block px-2 text-right text-sm font-medium tabular-nums text-muted-foreground">
          {formatCurrency(
            calculateGrossFromNet(
              calculateLaborSubtotal({
                billedMinutes: draft.billedMinutes,
                rateSnapshot: draft.rateSnapshot,
                discountPercent: draft.discountPercent,
              }),
              taxPercent,
            ),
          )}
        </span>,
      ],
    })),
  ];

  const partRows = [
    ...serviceParts.map((part) => readOnly ? { id: part.id, cells: partReadOnlyCells(part, getPartUnitPrice(part), getPartDiscountPercent(part), taxPercent) } : ({
      id: part.id,
      onEdit: () => onEditPart(part),
      onDelete: async () => {
        const shouldDelete = await confirm({
          tone: "danger",
          title: "Eliminar material",
          description: `¿Eliminar "${part.nameSnapshot}"?`,
          confirmAction: { label: "Eliminar", variant: "destructive" },
        });
        if (!shouldDelete) return;
        partDeleteMutation.mutate(part.id);
      },
      cells: [
        <MaterialLookupInput
          key="ref"
          value={part.referenceSnapshot ?? ""}
          searchBy="sku"
          dropdownWidth={360}
          onFreeTextChange={(value) =>
            partPatchMutation.mutate({
              partId: part.id,
              payload: { referenceSnapshot: value || null },
            })
          }
          onPick={(item) =>
            partPatchMutation.mutate({
              partId: part.id,
              payload: {
                referenceSnapshot: item.sku,
                nameSnapshot: item.name,
              },
            })
          }
        />,
        <MaterialLookupInput
          key="name"
          value={part.nameSnapshot}
          searchBy="name"
          multiline
          dropdownWidth={420}
          className={textCellClassName()}
          onFreeTextChange={(value) => {
            const next = value.trim();
            if (!next || next === part.nameSnapshot) return;
            partPatchMutation.mutate({
              partId: part.id,
              payload: { nameSnapshot: next },
            });
          }}
          onPick={(item) =>
            partPatchMutation.mutate({
              partId: part.id,
              payload: {
                referenceSnapshot: item.sku,
                nameSnapshot: item.name,
              },
            })
          }
        />,
        <input
          key="qty"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          defaultValue={String(part.quantity)}
          className={numericInputClassName()}
          onBlur={(event) =>
            partPatchMutation.mutate({
              partId: part.id,
              payload: {
                quantity: event.target.value,
                subtotalSnapshot: calculatePartSubtotal({
                  quantity: event.target.value,
                  unitPriceSnapshot: getPartUnitPrice(part),
                  discountPercent: getPartDiscountPercent(part),
                }),
              },
            })
          }
        />,
        <input
          key="price"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          defaultValue={
            getPartUnitPrice(part) != null ? String(getPartUnitPrice(part)) : ""
          }
          className={numericInputClassName()}
          onBlur={(event) =>
            partPatchMutation.mutate({
              partId: part.id,
              payload: {
                unitPriceSnapshot: event.target.value || null,
                saleUnitPriceSnapshot: event.target.value || null,
                subtotalSnapshot: calculatePartSubtotal({
                  quantity: part.quantity,
                  unitPriceSnapshot: event.target.value || null,
                  discountPercent: getPartDiscountPercent(part),
                }),
              },
            })
          }
        />,
        <input
          key="discount"
          type="number"
          inputMode="decimal"
          min={0}
          max={100}
          step="0.01"
          defaultValue={
            getPartDiscountPercent(part) != null
              ? String(getPartDiscountPercent(part))
              : "0"
          }
          className={numericInputClassName()}
          onBlur={(event) =>
            partPatchMutation.mutate({
              partId: part.id,
              payload: {
                saleDiscountPercent: event.target.value || null,
                subtotalSnapshot: calculatePartSubtotal({
                  quantity: part.quantity,
                  unitPriceSnapshot: getPartUnitPrice(part),
                  discountPercent: event.target.value || null,
                }),
              },
            })
          }
        />,
        <span key="tax" className="block px-2 text-right text-sm tabular-nums text-foreground">
          {formatDecimal(taxPercent)} %
        </span>,
        <span key="total" className="block px-2 text-right text-sm font-medium tabular-nums text-foreground">
          {formatCurrency(calculateGrossFromNet(part.subtotalSnapshot, taxPercent))}
        </span>,
      ],
    })),
    ...(readOnly ? [] : draftParts).map((draft) => ({
      id: draft.id,
      onDelete: () =>
        setDraftParts((prev) => prev.filter((item) => item.id !== draft.id)),
      cells: [
        <MaterialLookupInput
          key="ref"
          value={draft.referenceSnapshot}
          searchBy="sku"
          dropdownWidth={360}
          onInputChange={(value) =>
            setDraftParts((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? { ...item, referenceSnapshot: value }
                  : item,
              ),
            )
          }
          onFreeTextChange={(value) =>
            setDraftParts((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? { ...item, referenceSnapshot: value }
                  : item,
              ),
            )
          }
          onPick={(item) =>
            setDraftParts((prev) =>
              prev.map((current) =>
                current.id === draft.id
                  ? {
                      ...current,
                      inventoryItemId: item.inventoryItemId,
                      referenceSnapshot: item.sku,
                      nameSnapshot: item.name,
                    }
                  : current,
              ),
            )
          }
        />,
        <MaterialLookupInput
          key="name"
          className={textCellClassName()}
          value={draft.nameSnapshot}
          searchBy="name"
          multiline
          dropdownWidth={420}
          onInputChange={(value) =>
            setDraftParts((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? { ...item, nameSnapshot: value, inventoryItemId: null }
                  : item,
              ),
            )
          }
          onFreeTextChange={(value) =>
            setDraftParts((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? { ...item, nameSnapshot: value, inventoryItemId: null }
                  : item,
              ),
            )
          }
          onBlurCommit={() => void commitPartDraft(draft.id)}
          onPick={(item) =>
            setDraftParts((prev) =>
              prev.map((current) =>
                current.id === draft.id
                  ? {
                      ...current,
                      inventoryItemId: item.inventoryItemId,
                      referenceSnapshot: item.sku,
                      nameSnapshot: item.name,
                    }
                  : current,
              ),
            )
          }
        />,
        <input
          key="qty"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          className={numericInputClassName()}
          value={draft.quantity}
          onChange={(event) =>
            setDraftParts((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? { ...item, quantity: event.target.value }
                  : item,
              ),
            )
          }
        />,
        <input
          key="price"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          className={numericInputClassName()}
          value={draft.unitPriceSnapshot}
          onChange={(event) =>
            setDraftParts((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? { ...item, unitPriceSnapshot: event.target.value }
                  : item,
              ),
            )
          }
        />,
        <input
          key="discount"
          type="number"
          inputMode="decimal"
          min={0}
          max={100}
          step="0.01"
          className={numericInputClassName()}
          value={draft.discountPercent}
          onChange={(event) =>
            setDraftParts((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? { ...item, discountPercent: event.target.value }
                  : item,
              ),
            )
          }
        />,
        <span key="tax" className="block px-2 text-right text-sm tabular-nums text-muted-foreground">
          {formatDecimal(taxPercent)} %
        </span>,
        <span key="total" className="block px-2 text-right text-sm font-medium tabular-nums text-muted-foreground">
          {formatCurrency(
            calculateGrossFromNet(
              calculatePartSubtotal({
                quantity: draft.quantity,
                unitPriceSnapshot: draft.unitPriceSnapshot,
                discountPercent: draft.discountPercent,
              }),
              taxPercent,
            ),
          )}
        </span>,
      ],
    })),
  ];

  return (
    <article
      className={cn(
        "rounded-2xl border bg-white shadow-sm transition-shadow",
        isDragging && "opacity-80 shadow-lg ring-1 ring-border",
      )}
    >
      <div className="flex items-center gap-2 border-b px-3 py-2 md:gap-3 md:px-4 md:py-3">
        <button
          type="button"
          {...(readOnly ? {} : dragHandleProps)}
          onClick={() => setExpanded((prev) => !prev)}
          className={cn(
            "grid h-11 w-11 shrink-0 place-items-center rounded-lg border bg-muted/20 lg:h-[30px] lg:w-[30px]",
            !readOnly && "touch-none cursor-grab active:cursor-grabbing",
          )}
          aria-label={expanded ? "Contraer servicio" : "Expandir servicio"}
        >
          {expanded ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
        </button>

        <div
          className="min-w-0 flex-1"
          onMouseEnter={() => setIsNameHoverPreview(true)}
          onMouseLeave={() => {
            if (!isEditingName) setIsNameHoverPreview(false);
          }}
        >
          {readOnly ? (
            <h3 className="min-h-11 whitespace-normal break-words px-2 py-2 text-base font-semibold leading-snug md:text-lg lg:min-h-[30px] lg:py-1">
              {service.name}
            </h3>
          ) : isEditingName || isNameHoverPreview ? (
            <textarea
              ref={nameInputRef}
              rows={1}
              value={nameDraft}
              readOnly={!isEditingName}
              tabIndex={isEditingName ? 0 : -1}
              onClick={() => {
                if (!isEditingName) setIsEditingName(true);
              }}
              onChange={(event) => {
                if (!isEditingName) return;
                setNameDraft(event.target.value);
              }}
              onBlur={() => {
                if (!isEditingName) return;
                void handleCommitServiceName();
              }}
              onKeyDown={(event) => {
                if (!isEditingName) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  void handleCommitServiceName();
                  return;
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  setNameDraft(service.name);
                  setIsEditingName(false);
                  setIsNameHoverPreview(false);
                }
              }}
              className={cn(
                inlineInputClassName(),
                "block min-h-11 resize-none whitespace-normal break-words py-2 text-base font-semibold leading-snug md:min-h-9 md:text-lg",
                !isEditingName && "cursor-text text-foreground",
              )}
            />
          ) : (
            <button
              type="button"
              onClick={() => setIsEditingName(true)}
              className="min-h-11 w-full touch-manipulation whitespace-normal break-words rounded-md px-2 py-1 text-left text-base font-semibold leading-snug hover:bg-white hover:text-primary active:bg-white lg:min-h-[30px] lg:text-lg"
            >
              {service.name}
            </button>
          )}
        </div>

        {readOnly ? (
          <span className="shrink-0 px-2 text-xs font-medium text-muted-foreground">
            {SERVICE_STATUS_OPTIONS.find((option) => option.value === service.status)?.label ?? service.status}
          </span>
        ) : (
        <div className="flex shrink-0 items-center gap-2">
          <select
            value={service.status}
            onChange={(event) =>
              servicePatchMutation.mutate({
                status: event.target.value as WorkOrderService["status"],
              })
            }
            className="hidden h-8 max-w-none rounded-md border border-transparent bg-transparent px-2 text-xs font-medium text-muted-foreground hover:border-border focus:border-primary focus:bg-white focus:outline-none md:block"
          >
            <option value="DRAFT">Borrador</option>
            <option value="IN_PROGRESS">En curso</option>
            <option value="DONE">Completado</option>
            <option value="CANCELLED">Cancelado</option>
          </select>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className={cn(
                  "h-11 w-11 shrink-0 md:hidden",
                  SERVICE_STATUS_OPTIONS.find((option) => option.value === service.status)?.className,
                )}
                aria-label={`Estado: ${SERVICE_STATUS_OPTIONS.find((option) => option.value === service.status)?.label ?? service.status}`}
              >
                {(() => {
                  const Icon =
                    SERVICE_STATUS_OPTIONS.find((option) => option.value === service.status)?.icon ??
                    Pencil;
                  return <Icon className="h-4 w-4" />;
                })()}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {SERVICE_STATUS_OPTIONS.map((option) => {
                const Icon = option.icon;
                return (
                  <DropdownMenuItem
                    key={option.value}
                    className={cn("gap-2", option.className)}
                    onClick={() => servicePatchMutation.mutate({ status: option.value })}
                  >
                    <Icon className="h-4 w-4" />
                    {option.label}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="h-11 w-11 shrink-0 lg:h-[30px] lg:w-[30px]"
                aria-label="Acciones del servicio"
              >
                <EllipsisVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canWriteAdminFeatures(user?.role) ? (
                <DropdownMenuItem onClick={() => setIsSaveTemplateOpen(true)}>
                  Guardar plantilla
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onClick={() => onEditService(service)}>
                Mostrar en panel
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-destructive"
                onClick={() => onDeleteService(service)}
              >
                Eliminar servicio
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        )}
      </div>

      <SaveServiceAsTemplateDialog
        open={isSaveTemplateOpen}
        onOpenChange={setIsSaveTemplateOpen}
        workOrderId={workOrderId}
        service={service}
      />
      <ApplyInspectionTemplateDialog
        open={isInspectionPickerOpen}
        onOpenChange={setIsInspectionPickerOpen}
        workOrderId={workOrderId}
        serviceId={service.id}
        onApply={(templateId) => applyInspectionMutation.mutate(templateId)}
        isSubmitting={applyInspectionMutation.isPending}
        errorMessage={applyInspectionMutation.error?.message}
      />
      <StartTimerModal
        open={isStartTimerOpen}
        onOpenChange={setIsStartTimerOpen}
        prefilledWorkOrderId={workOrderId}
        prefilledServiceId={service.id}
      />

      {expanded ? (
        <div className="space-y-4 p-3 md:p-4">
          {readOnly ? (
            service.note ? (
              <p className="whitespace-pre-wrap rounded-xl border bg-muted/20 px-3 py-2 text-sm text-foreground">
                {service.note}
              </p>
            ) : null
          ) : !noteOpen ? (
            <button
              type="button"
              onClick={() => setNoteOpen(true)}
              className="rounded-xl border border-dashed px-4 py-3 text-sm text-primary"
            >
              + Añadir Nota
            </button>
          ) : (
            <textarea
              className="min-h-20 w-full rounded-xl border px-3 py-2 text-sm"
              placeholder="Añadir nota del servicio"
              value={noteDraft}
              onChange={(event) => setNoteDraft(event.target.value)}
              onBlur={() =>
                servicePatchMutation.mutate({ note: noteDraft || null })
              }
            />
          )}

          <ReorderableEditableTable
            icon={<Wrench className="h-4 w-4" />}
            columns={[
              {
                key: "labor",
                header: "M.O.",
                width: "34%",
                minWidthPx: 180,
                multiline: true,
                cellClassName: "min-w-0",
              },
              { key: "hours", header: "Tiempo", width: "20%", minWidthPx: 124 },
              { key: "rate", header: "Precio", width: "12%", minWidthPx: 76, headerClassName: "text-right" },
              {
                key: "discount",
                header: "Dto. %",
                width: "10%",
                minWidthPx: 64,
                headerClassName: "text-right",
              },
              {
                key: "tax",
                header: "Impuesto",
                width: "11%",
                minWidthPx: 72,
                headerClassName: "text-right",
              },
              {
                key: "total",
                header: "Total",
                width: "13%",
                minWidthPx: 88,
                headerClassName: "text-right",
              },
            ]}
            rows={laborRows}
            readOnly={readOnly}
            summary={{
              desktop: <DesktopPricingTotals totals={laborTotals} />,
              mobile: <MobilePricingTotals totals={laborTotals} />,
            }}
            addLabel="Añadir M.O."
            onAdd={() => {
              if (isMobile) {
                onEditLabor(service, null);
                return;
              }
              addLaborDraft();
            }}
            onReorder={(orderedIds) => reorderLaborsMutation.mutate(orderedIds)}
            showMobileDelete={false}
            mobileCardRenderer={(row) => {
              const labor = labors.find((l) => l.id === row.id);
              const draft = draftLabors.find((d) => d.id === row.id);
              const name = labor?.name ?? draft?.name ?? "";
              const minutes = labor?.billedMinutes ?? draft?.billedMinutes ?? "";
              const rate = labor?.rateSnapshot ?? draft?.rateSnapshot ?? "";
              const subtotal = labor
                ? labor.subtotalSnapshot
                : draft
                  ? calculateLaborNetSubtotal({ billedMinutes: draft.billedMinutes, hourlyRate: draft.rateSnapshot, discountPercent: draft.discountPercent })
                  : 0;
              const discount = labor?.discountPercent ?? draft?.discountPercent ?? 0;
              const tags = labor?.tags ?? parseTags(draft?.tagsText ?? "");
              const hours = toFiniteNumber(minutes) / 60;
              const hasMinutes = minutes !== "" && minutes !== null && minutes !== undefined;
              const hasRate = rate !== "" && rate !== null && rate !== undefined;
              return (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 flex-1 text-sm font-medium">{name}</p>
                  </div>
                  {tags.length > 0 ? (
                    <p className="mt-0.5 text-xs text-muted-foreground">{tags.join(" · ")}</p>
                  ) : null}
                  <div className="mt-2 flex items-end justify-between gap-3 text-xs text-muted-foreground">
                    <span>
                      {hasMinutes ? `${hours.toLocaleString("es-ES", { maximumFractionDigits: 2 })} h` : "—"}
                      {" × "}
                      {hasRate ? `${formatCurrency(rate)}/h` : "—"}
                    </span>
                    <div className="text-right">
                      {toFiniteNumber(discount) > 0 ? <p>Dto. {discount}%</p> : null}
                      <p className="font-medium text-foreground">{formatCurrency(subtotal)} neto</p>
                      <p>{formatCurrency(calculateGrossFromNet(subtotal, taxPercent))} IVA inc.</p>
                    </div>
                  </div>
                </>
              );
            }}
          />

          <ServiceTimeEntriesSection
            workOrderServiceId={service.id}
            service={service}
            onStartTimer={() => setIsStartTimerOpen(true)}
            canStartTimer={
              !readOnly &&
              (user?.role === "MECHANIC" ||
              user?.role === "ADMIN" ||
              user?.role === "SUPERADMIN")
            }
          />

          <ReorderableEditableTable
            icon={<Package className="h-4 w-4" />}
            columns={[
              {
                key: "ref",
                header: "Referencia",
                width: "16%",
                minWidthPx: 104,
              },
              {
                key: "name",
                header: "Material",
                width: "30%",
                minWidthPx: 160,
                multiline: true,
                cellClassName: "min-w-0",
              },
              { key: "qty", header: "Cantidad", width: "10%", minWidthPx: 72, headerClassName: "text-right" },
              { key: "price", header: "Precio", width: "12%", minWidthPx: 84, headerClassName: "text-right" },
              {
                key: "discount",
                header: "Dto. %",
                width: "10%",
                minWidthPx: 64,
                headerClassName: "text-right",
              },
              {
                key: "tax",
                header: "Impuesto",
                width: "10%",
                minWidthPx: 72,
                headerClassName: "text-right",
              },
              {
                key: "total",
                header: "Total",
                width: "12%",
                minWidthPx: 88,
                headerClassName: "text-right",
              },
            ]}
            rows={partRows}
            readOnly={readOnly}
            summary={{
              desktop: <DesktopPricingTotals totals={partTotals} />,
              mobile: <MobilePricingTotals totals={partTotals} />,
            }}
            addLabel="Añadir Material"
            onAdd={() => {
              if (isMobile) {
                onCreatePart(service.id);
                return;
              }
              addPartDraft();
            }}
            onReorder={(orderedIds) => reorderPartsMutation.mutate(orderedIds)}
            showMobileDelete={false}
            mobileCardRenderer={(row) => {
              const part = serviceParts.find((p) => p.id === row.id);
              const draft = draftParts.find((d) => d.id === row.id);
              const name = part?.nameSnapshot ?? draft?.nameSnapshot ?? "";
              const ref = part?.referenceSnapshot ?? draft?.referenceSnapshot ?? "";
              const qty = part?.quantity ?? draft?.quantity ?? "";
              const price = part ? getPartUnitPrice(part) : draft?.unitPriceSnapshot ?? "";
              const subtotal = part
                ? part.subtotalSnapshot
                : draft
                  ? calculatePartSubtotal({ quantity: draft.quantity, unitPriceSnapshot: draft.unitPriceSnapshot, discountPercent: draft.discountPercent })
                  : 0;
              const discount = part ? getPartDiscountPercent(part) : draft?.discountPercent ?? 0;
              const tags = part?.tags ?? parseTags(draft?.tagsText ?? "");
              const hasQuantity = qty !== "" && qty !== null && qty !== undefined;
              const hasPrice = price !== "" && price !== null && price !== undefined;
              return (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 flex-1 text-sm font-medium">{name || "–"}</p>
                  </div>
                  {tags.length > 0 ? (
                    <p className="mt-0.5 text-xs text-muted-foreground">{tags.join(" · ")}</p>
                  ) : ref ? <p className="text-xs text-muted-foreground">{ref}</p> : null}
                  <div className="mt-2 flex items-end justify-between gap-3 text-xs text-muted-foreground">
                    <span>
                      {hasQuantity ? qty : "—"}
                      {" × "}
                      {hasPrice ? formatCurrency(price) : "—"}
                    </span>
                    <div className="text-right">
                      {toFiniteNumber(discount) > 0 ? <p>Dto. {discount}%</p> : null}
                      <p className="font-medium text-foreground">{formatCurrency(subtotal)} neto</p>
                      <p>{formatCurrency(calculateGrossFromNet(subtotal, taxPercent))} IVA inc.</p>
                    </div>
                  </div>
                </>
              );
            }}
          />

          <section className="space-y-3 rounded-xl border border-border bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <ClipboardCheck className="h-4 w-4 shrink-0 text-primary" />
                <p className="truncate text-sm font-semibold text-foreground">
                  Inspecciones
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {!readOnly && canWriteAdminFeatures(user?.role) ? (
                  <Button
                    size="icon"
                    className="h-11 w-11 lg:h-[30px] lg:w-auto lg:px-3"
                    onClick={() => setIsInspectionPickerOpen(true)}
                  >
                    <Plus className="h-4 w-4" />
                    <span className="hidden md:inline">Añadir inspección</span>
                    <span className="sr-only md:hidden">Añadir inspección</span>
                  </Button>
                ) : null}
                <button
                  type="button"
                  className="grid h-11 w-11 touch-manipulation place-items-center rounded-md text-muted-foreground hover:bg-white hover:text-foreground active:bg-white lg:h-[30px] lg:w-[30px]"
                  onClick={() => setInspectionsOpen((value) => !value)}
                  aria-label={
                    inspectionsOpen
                      ? "Contraer inspecciones"
                      : "Expandir inspecciones"
                  }
                >
                  {inspectionsOpen ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {inspectionsOpen && inspectionsQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">
                Cargando inspecciones…
              </p>
            ) : null}

            {linkedInspections.length > 0 && inspectionsOpen
              ? linkedInspections.map((inspection: WorkOrderInspection) => {
                  const completedCount =
                    inspection.totalItems - inspection.missingCount;
                  const completedPercent =
                    inspection.totalItems > 0
                      ? Math.round(
                          (completedCount / inspection.totalItems) * 100,
                        )
                      : 0;
                  return (
                    <div
                      key={inspection.id}
                      className="rounded-xl border bg-white p-3 shadow-sm transition hover:border-primary/30"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-foreground">
                            {inspection.nameSnapshot}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span
                              className={
                                inspection.status === "COMPLETED"
                                  ? "rounded-full bg-emerald-50 px-2 py-1 font-medium text-emerald-700 ring-1 ring-emerald-200"
                                  : "rounded-full bg-amber-50 px-2 py-1 font-medium text-amber-700 ring-1 ring-amber-200"
                              }
                            >
                              {inspection.status === "COMPLETED"
                                ? "Completada"
                                : "En progreso"}
                            </span>
                            <span>{completedPercent}% completado</span>
                            <span>{inspection.totalItems} ítems</span>
                          </div>
                        </div>
                        {!readOnly && canWriteAdminFeatures(user?.role) ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="shrink-0"
                            disabled={unlinkInspectionMutation.isPending}
                            onClick={async () => {
                              const approved = await confirm({
                                tone: "danger",
                                title: "Desvincular inspección",
                                description: `¿Desvincular "${inspection.nameSnapshot}" de este servicio?`,
                                confirmAction: {
                                  label: "Desvincular",
                                  variant: "destructive",
                                },
                              });
                              if (!approved) return;
                              unlinkInspectionMutation.mutate(inspection.id);
                            }}
                          >
                            Quitar
                          </Button>
                        ) : null}
                      </div>
                      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${completedPercent}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              : null}

            {applyInspectionMutation.error ||
            unlinkInspectionMutation.error ||
            inspectionsQuery.error ? (
              <p className="text-sm text-destructive">
                {applyInspectionMutation.error?.message ||
                  unlinkInspectionMutation.error?.message ||
                  inspectionsQuery.error?.message}
              </p>
            ) : null}
          </section>

          {laborsQuery.error ? (
            <p className="text-sm text-destructive">
              {laborsQuery.error.message}
            </p>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
