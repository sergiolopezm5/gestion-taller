import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
} from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  MoreHorizontal,
  Package,
  Trash2,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsMobile } from "@/shared/hooks/use-is-mobile";
import { useAuth } from "@/features/auth/model/auth-store";
import { canWriteAdminFeatures } from "@/features/auth/lib/permissions";
import { SaveServiceAsTemplateDialog } from "@/features/serviceTemplates/components/save-service-as-template-dialog";
import {
  applyInspectionTemplateToServiceRequest,
  getWorkOrderInspectionsRequest,
  unlinkServiceInspectionRequest,
} from "@/features/workOrderInspections/api/work-order-inspections-api";
import { ApplyInspectionTemplateDialog } from "@/features/workOrderInspections/components/apply-inspection-template-dialog";
import {
  createWorkOrderServiceLaborRequest,
  deleteWorkOrderServiceLaborRequest,
  getWorkOrderServiceLaborsRequest,
  reorderWorkOrderServiceLaborsRequest,
  updateWorkOrderServiceLaborRequest,
  updateWorkOrderServiceRequest,
} from "@/features/workOrderServices/api/work-order-services-api";
import { InlineMultilineTextField } from "@/features/workOrderServices/components/inline-multiline-text-field";
import { InlineTagsEditor } from "@/features/workOrderServices/components/inline-tags-editor";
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
import { formatCurrency } from "@/shared/lib/format";
import { useAppAlert } from "@/shared/ui/use-app-alert";
import { cn } from "@/lib/utils";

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
    labor: WorkOrderServiceLabor,
  ) => void;
  onEditPart: (part: WorkOrderPart) => void;
};

type LaborDraft = {
  id: string;
  name: string;
  tagsText: string;
  tagColors: Record<string, WorkflowTagColorKey>;
  status: WorkOrderServiceLabor["status"];
  billedMinutes: string;
  rateSnapshot: string;
  discountAmount: string;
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
  discountAmount: string;
  saleUnitPriceSnapshot?: string | null;
  saleDiscountAmount?: string | null;
};

function inlineInputClassName() {
  return "h-8 w-full rounded-md border border-transparent bg-transparent px-2 text-sm hover:border-border focus:border-primary focus:bg-white focus:outline-none";
}

function textCellClassName() {
  return "min-h-8 w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm leading-tight whitespace-normal break-words hover:border-border focus:border-primary focus:bg-white focus:outline-none";
}

function numericInputClassName() {
  return "h-8 w-full rounded-md border border-transparent bg-transparent px-1 text-right text-xs hover:border-border focus:border-primary focus:bg-white focus:outline-none";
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

function toNumberOrZero(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return 0;
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function calculateLaborSubtotal({
  billedMinutes,
  rateSnapshot,
  discountAmount,
}: {
  billedMinutes: string | number | null | undefined;
  rateSnapshot: string | number | null | undefined;
  discountAmount: string | number | null | undefined;
}) {
  const base = toNumberOrZero(billedMinutes) * toNumberOrZero(rateSnapshot);
  return base - toNumberOrZero(discountAmount);
}

function calculatePartSubtotal({
  quantity,
  unitPriceSnapshot,
  discountAmount,
}: {
  quantity: string | number | null | undefined;
  unitPriceSnapshot: string | number | null | undefined;
  discountAmount: string | number | null | undefined;
}) {
  const base = toNumberOrZero(quantity) * toNumberOrZero(unitPriceSnapshot);
  return base - toNumberOrZero(discountAmount);
}

function getPartUnitPrice(part: WorkOrderPart) {
  return part.saleUnitPriceSnapshot ?? part.unitPriceSnapshot;
}

function getPartDiscountAmount(part: WorkOrderPart) {
  return part.saleDiscountAmount ?? part.discountAmount;
}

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
}: Props) {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const { confirm } = useAppAlert();
  const [expanded, setExpanded] = useState(Boolean(defaultExpanded));
  const [isSaveTemplateOpen, setIsSaveTemplateOpen] = useState(false);
  const [isInspectionPickerOpen, setIsInspectionPickerOpen] = useState(false);
  const [isEditingName, setIsEditingName] = useState(
    Boolean(autofocusTitle) || service.name === "Nuevo servicio",
  );
  const [isNameHoverPreview, setIsNameHoverPreview] = useState(false);
  const [nameDraft, setNameDraft] = useState(service.name);
  const [noteOpen, setNoteOpen] = useState(Boolean(service.note));
  const [noteDraft, setNoteDraft] = useState(service.note ?? "");
  const [draftLabors, setDraftLabors] = useState<LaborDraft[]>([]);
  const [draftParts, setDraftParts] = useState<PartDraft[]>([]);
  const [pendingFocusLaborDraftId, setPendingFocusLaborDraftId] = useState<
    string | null
  >(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    if (!pendingFocusLaborDraftId) return;
    const frame = window.requestAnimationFrame(() =>
      setPendingFocusLaborDraftId(null),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [pendingFocusLaborDraftId]);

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
        discountAmount: payload.discountAmount || null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workOrderServiceLabors(workOrderId, service.id),
      });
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
              discountAmount: next.discountAmount,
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
        queryKey: queryKeys.workOrderServiceLabors(workOrderId, service.id),
      });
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
        discountAmount: payload.discountAmount || null,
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
              unitPriceSnapshot: next.unitPriceSnapshot,
              discountAmount: next.discountAmount,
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

  const serviceTotal = useMemo(() => {
    const persistedLaborTotal = labors.reduce(
      (sum, labor) => sum + toNumberOrZero(labor.subtotalSnapshot),
      0,
    );
    const draftLaborTotal = draftLabors.reduce(
      (sum, labor) =>
        sum +
        calculateLaborSubtotal({
          billedMinutes: labor.billedMinutes,
          rateSnapshot: labor.rateSnapshot,
          discountAmount: labor.discountAmount,
        }),
      0,
    );
    const persistedPartTotal = serviceParts.reduce(
      (sum, part) => sum + toNumberOrZero(part.subtotalSnapshot),
      0,
    );
    const draftPartTotal = draftParts.reduce(
      (sum, part) =>
        sum +
        calculatePartSubtotal({
          quantity: part.quantity,
          unitPriceSnapshot: part.unitPriceSnapshot,
          discountAmount: part.discountAmount,
        }),
      0,
    );

    return (
      persistedLaborTotal +
      draftLaborTotal +
      persistedPartTotal +
      draftPartTotal
    );
  }, [draftLabors, draftParts, labors, serviceParts]);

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
        name: service.name,
        tagsText: "",
        tagColors: {},
        status: "PENDING",
        billedMinutes: "",
        rateSnapshot: "",
        discountAmount: "",
      },
    ]);
    setPendingFocusLaborDraftId(draftId);
  }

  async function commitLaborDraft(draftId: string) {
    const draft = draftLabors.find((item) => item.id === draftId);
    if (!draft) return;
    if (!draft.name.trim()) return;

    await laborCreateMutation.mutateAsync({
      name: draft.name.trim(),
      tagsText: draft.tagsText,
      tagColors: draft.tagColors,
      status: draft.status,
      billedMinutes: draft.billedMinutes,
      rateSnapshot: draft.rateSnapshot,
      discountAmount: draft.discountAmount,
    });
    setDraftLabors((prev) => prev.filter((item) => item.id !== draftId));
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
        discountAmount: "0",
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
      discountAmount: draft.discountAmount,
      saleDiscountAmount: draft.discountAmount || null,
    });
    setDraftParts((prev) => prev.filter((item) => item.id !== draftId));
  }

  const laborRows = [
    ...labors.map((labor) => ({
      id: labor.id,
      onClick: () => onEditLabor(service, labor),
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
        <InlineTagsEditor
          key="tags"
          tags={labor.tags}
          tagColors={labor.tagColors}
          onChange={(next) =>
            laborPatchMutation.mutate({
              laborId: labor.id,
              payload: { tags: next.tags, tagColors: next.tagColors },
            })
          }
        />,
        <select
          key="status"
          defaultValue={labor.status}
          className={inlineInputClassName()}
          onChange={(event) =>
            laborPatchMutation.mutate({
              laborId: labor.id,
              payload: {
                status: event.target.value as WorkOrderServiceLabor["status"],
              },
            })
          }
        >
          <option value="PENDING">PENDING</option>
          <option value="IN_PROGRESS">IN_PROGRESS</option>
          <option value="DONE">DONE</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>,
        <input
          key="hours"
          defaultValue={
            labor.billedMinutes != null ? String(labor.billedMinutes) : ""
          }
          className={numericInputClassName()}
          onBlur={(event) => {
            const billedMinutes = event.target.value
              ? Number(event.target.value)
              : null;
            laborPatchMutation.mutate({
              laborId: labor.id,
              payload: {
                billedMinutes,
                subtotalSnapshot: calculateLaborSubtotal({
                  billedMinutes,
                  rateSnapshot: labor.rateSnapshot,
                  discountAmount: labor.discountAmount,
                }),
              },
            });
          }}
        />,
        <input
          key="rate"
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
                  discountAmount: labor.discountAmount,
                }),
              },
            })
          }
        />,
        <input
          key="discount"
          defaultValue={
            labor.discountAmount != null ? String(labor.discountAmount) : ""
          }
          className={numericInputClassName()}
          onBlur={(event) =>
            laborPatchMutation.mutate({
              laborId: labor.id,
              payload: {
                discountAmount: event.target.value || null,
                subtotalSnapshot: calculateLaborSubtotal({
                  billedMinutes: labor.billedMinutes,
                  rateSnapshot: labor.rateSnapshot,
                  discountAmount: event.target.value || null,
                }),
              },
            })
          }
        />,
        <span key="subtotal" className="px-2 text-sm text-foreground">
          {formatCurrency(labor.subtotalSnapshot)}
        </span>,
      ],
    })),
    ...draftLabors.map((draft) => ({
      id: draft.id,
      onDelete: () =>
        setDraftLabors((prev) => prev.filter((item) => item.id !== draft.id)),
      cells: [
        <InlineMultilineTextField
          key="name"
          value={draft.name}
          className={textCellClassName()}
          placeholder="Enter labor..."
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
        <InlineTagsEditor
          key="tags"
          tags={parseTags(draft.tagsText)}
          tagColors={draft.tagColors}
          onChange={(next) =>
            setDraftLabors((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? {
                      ...item,
                      tagsText: next.tags.join(", "),
                      tagColors: next.tagColors,
                    }
                  : item,
              ),
            )
          }
        />,
        <select
          key="status"
          value={draft.status}
          className={inlineInputClassName()}
          onChange={(event) =>
            setDraftLabors((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? {
                      ...item,
                      status: event.target.value as LaborDraft["status"],
                    }
                  : item,
              ),
            )
          }
        >
          <option value="PENDING">PENDING</option>
          <option value="IN_PROGRESS">IN_PROGRESS</option>
          <option value="DONE">DONE</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>,
        <input
          key="hours"
          value={draft.billedMinutes}
          className={numericInputClassName()}
          onChange={(event) =>
            setDraftLabors((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? { ...item, billedMinutes: event.target.value }
                  : item,
              ),
            )
          }
        />,
        <input
          key="rate"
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
          value={draft.discountAmount}
          className={numericInputClassName()}
          onChange={(event) =>
            setDraftLabors((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? { ...item, discountAmount: event.target.value }
                  : item,
              ),
            )
          }
        />,
        <span key="subtotal" className="px-2 text-sm text-muted-foreground">
          {formatCurrency(
            calculateLaborSubtotal({
              billedMinutes: draft.billedMinutes,
              rateSnapshot: draft.rateSnapshot,
              discountAmount: draft.discountAmount,
            }),
          )}
        </span>,
      ],
    })),
  ];

  const partRows = [
    ...serviceParts.map((part) => ({
      id: part.id,
      onClick: () => onEditPart(part),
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
        <InlineTagsEditor
          key="tags"
          tags={part.tags}
          tagColors={part.tagColors}
          onChange={(next) =>
            partPatchMutation.mutate({
              partId: part.id,
              payload: { tags: next.tags, tagColors: next.tagColors },
            })
          }
        />,
        <input
          key="qty"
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
                  discountAmount: getPartDiscountAmount(part),
                }),
              },
            })
          }
        />,
        <input
          key="price"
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
                  discountAmount: getPartDiscountAmount(part),
                }),
              },
            })
          }
        />,
        <input
          key="discount"
          defaultValue={
            getPartDiscountAmount(part) != null
              ? String(getPartDiscountAmount(part))
              : "0"
          }
          className={numericInputClassName()}
          onBlur={(event) =>
            partPatchMutation.mutate({
              partId: part.id,
              payload: {
                discountAmount: event.target.value || null,
                saleDiscountAmount: event.target.value || null,
                subtotalSnapshot: calculatePartSubtotal({
                  quantity: part.quantity,
                  unitPriceSnapshot: getPartUnitPrice(part),
                  discountAmount: event.target.value || null,
                }),
              },
            })
          }
        />,
        <span key="subtotal" className="px-2 text-sm text-foreground">
          {formatCurrency(part.subtotalSnapshot)}
        </span>,
      ],
    })),
    ...draftParts.map((draft) => ({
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
        <InlineTagsEditor
          key="tags"
          tags={parseTags(draft.tagsText)}
          tagColors={draft.tagColors}
          onChange={(next) =>
            setDraftParts((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? {
                      ...item,
                      tagsText: next.tags.join(", "),
                      tagColors: next.tagColors,
                    }
                  : item,
              ),
            )
          }
        />,
        <input
          key="qty"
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
          className={numericInputClassName()}
          value={draft.discountAmount}
          onChange={(event) =>
            setDraftParts((prev) =>
              prev.map((item) =>
                item.id === draft.id
                  ? { ...item, discountAmount: event.target.value }
                  : item,
              ),
            )
          }
        />,
        <span key="subtotal" className="px-2 text-sm text-muted-foreground">
          {formatCurrency(
            calculatePartSubtotal({
              quantity: draft.quantity,
              unitPriceSnapshot: draft.unitPriceSnapshot,
              discountAmount: draft.discountAmount,
            }),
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
          {...dragHandleProps}
          onClick={() => setExpanded((prev) => !prev)}
          className="grid h-8 w-8 shrink-0 cursor-grab place-items-center rounded-lg border bg-muted/20 active:cursor-grabbing"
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
          {isEditingName || isNameHoverPreview ? (
            <input
              ref={nameInputRef}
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
                "h-8 text-base font-semibold md:h-9 md:text-lg",
                !isEditingName && "cursor-text text-foreground",
              )}
            />
          ) : (
            <button
              type="button"
              onClick={() => setIsEditingName(true)}
              className="truncate rounded-md px-2 py-0.5 text-left text-base font-semibold hover:bg-white hover:text-primary md:py-1 md:text-lg"
            >
              {service.name}
            </button>
          )}
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground md:mt-1 md:gap-2">
            <select
              value={service.status}
              onChange={(event) =>
                servicePatchMutation.mutate({
                  status: event.target.value as WorkOrderService["status"],
                })
              }
              className="h-6 rounded-md border border-transparent bg-muted/20 px-1.5 py-0.5 text-xs hover:border-border focus:border-primary focus:bg-white md:h-7 md:px-2 md:py-1"
            >
              <option value="DRAFT">DRAFT</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="DONE">DONE</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
            <span className="hidden md:inline">
              {service.tags.length ? service.tags.join(" · ") : "Sin tags"}
            </span>
          </div>
        </div>

        <span className="shrink-0 rounded-lg border px-2 py-1.5 text-xs font-medium md:px-3 md:py-2 md:text-sm">
          {formatCurrency(serviceTotal)}
        </span>

        {isMobile ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onEditService(service)}>
                Panel
              </DropdownMenuItem>
              {canWriteAdminFeatures(user?.role) ? (
                <DropdownMenuItem onClick={() => setIsSaveTemplateOpen(true)}>
                  Guardar plantilla
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                className="text-destructive"
                onClick={() => onDeleteService(service)}
              >
                Eliminar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <div className="flex shrink-0 items-center gap-1">
            {canWriteAdminFeatures(user?.role) ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsSaveTemplateOpen(true)}
              >
                Guardar plantilla
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onEditService(service)}
            >
              Panel
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => onDeleteService(service)}
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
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

      {expanded ? (
        <div className="space-y-4 p-4">
          {!noteOpen ? (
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

          <section className="space-y-3 rounded-xl border border-border bg-muted/20 p-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2">
                <ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Inspecciones
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Plantillas vinculadas a este servicio y visibles en el tab
                    global.
                  </p>
                </div>
              </div>
              {canWriteAdminFeatures(user?.role) ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setIsInspectionPickerOpen(true)}
                >
                  Añadir inspección
                </Button>
              ) : null}
            </div>

            {inspectionsQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">
                Cargando inspecciones…
              </p>
            ) : null}

            {linkedInspections.length === 0 && !inspectionsQuery.isLoading ? (
              <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed bg-white px-3 py-5 text-center text-sm text-muted-foreground">
                <ClipboardCheck className="h-5 w-5 text-muted-foreground/50" />
                No hay inspecciones vinculadas a este servicio.
              </div>
            ) : null}

            {linkedInspections.map((inspection: WorkOrderInspection) => {
              const completedCount =
                inspection.totalItems - inspection.missingCount;
              const completedPercent =
                inspection.totalItems > 0
                  ? Math.round((completedCount / inspection.totalItems) * 100)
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
                    {canWriteAdminFeatures(user?.role) ? (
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
            })}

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

          <ReorderableEditableTable
            icon={<Wrench className="h-4 w-4" />}
            columns={[
              {
                key: "labor",
                header: "M.O.",
                width: "30%",
                minWidthPx: 180,
                multiline: true,
                cellClassName: "min-w-0",
              },
              {
                key: "tags",
                header: "Tags",
                width: "16%",
                minWidthPx: 120,
                cellClassName: "min-w-0",
                hideBelow: "xl",
              },
              {
                key: "status",
                header: "Estado",
                width: "14%",
                minWidthPx: 120,
                hideBelow: "xl",
              },
              { key: "hours", header: "Horas", width: "8%", minWidthPx: 72 },
              { key: "rate", header: "Rate/hr", width: "9%", minWidthPx: 84 },
              {
                key: "discount",
                header: "Descuento",
                width: "14%",
                minWidthPx: 72,
              },
              {
                key: "subtotal",
                header: "Subtotal",
                width: "10%",
                minWidthPx: 96,
              },
            ]}
            rows={laborRows}
            addLabel="Añadir M.O."
            onAdd={addLaborDraft}
            onReorder={(orderedIds) => reorderLaborsMutation.mutate(orderedIds)}
            mobileCardRenderer={(row) => {
              const labor = labors.find((l) => l.id === row.id);
              const draft = draftLabors.find((d) => d.id === row.id);
              const name = labor?.name ?? draft?.name ?? "";
              const minutes = labor?.billedMinutes ?? draft?.billedMinutes ?? "";
              const rate = labor?.rateSnapshot ?? draft?.rateSnapshot ?? "";
              const subtotal = labor
                ? labor.subtotalSnapshot
                : draft
                  ? calculateLaborSubtotal({ billedMinutes: draft.billedMinutes, rateSnapshot: draft.rateSnapshot, discountAmount: draft.discountAmount })
                  : 0;
              return (
                <>
                  <p className="text-sm font-medium">{name}</p>
                  <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                    <span>{minutes ? `${minutes} min` : "–"} · {rate ? `${rate}/hr` : "–"}</span>
                    <span className="font-medium text-foreground">{formatCurrency(subtotal)}</span>
                  </div>
                </>
              );
            }}
          />

          <ReorderableEditableTable
            icon={<Package className="h-4 w-4" />}
            columns={[
              {
                key: "ref",
                header: "Referencia",
                width: "18%",
                minWidthPx: 140,
              },
              {
                key: "name",
                header: "Material",
                width: "26%",
                minWidthPx: 180,
                multiline: true,
                cellClassName: "min-w-0",
              },
              {
                key: "tags",
                header: "Tags",
                width: "14%",
                minWidthPx: 112,
                cellClassName: "min-w-0",
                hideBelow: "xl",
              },
              { key: "qty", header: "Cantidad", width: "10%", minWidthPx: 72 },
              { key: "price", header: "Precio", width: "12%", minWidthPx: 84 },
              {
                key: "discount",
                header: "Descuento",
                width: "14%",
                minWidthPx: 72,
              },
              {
                key: "subtotal",
                header: "Subtotal",
                width: "10%",
                minWidthPx: 96,
              },
            ]}
            rows={partRows}
            addLabel="Añadir Material"
            onAdd={addPartDraft}
            onReorder={(orderedIds) => reorderPartsMutation.mutate(orderedIds)}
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
                  ? calculatePartSubtotal({ quantity: draft.quantity, unitPriceSnapshot: draft.unitPriceSnapshot, discountAmount: draft.discountAmount })
                  : 0;
              return (
                <>
                  <p className="text-sm font-medium">{name || "–"}</p>
                  {ref ? <p className="text-xs text-muted-foreground">{ref}</p> : null}
                  <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                    <span>{qty} × {price || "–"}</span>
                    <span className="font-medium text-foreground">{formatCurrency(subtotal)}</span>
                  </div>
                </>
              );
            }}
          />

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
