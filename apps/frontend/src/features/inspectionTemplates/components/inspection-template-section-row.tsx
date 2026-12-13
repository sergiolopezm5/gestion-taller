import { Button } from '@/components/ui/button'
import { InspectionTemplateRowForm } from '@/features/inspectionTemplates/components/inspection-template-row-form'
import { INSPECTION_TEMPLATE_LIMITS as L } from '@/features/inspectionTemplates/model/limits'
import {
  inspectionItemSchema,
  inspectionSectionSchema,
} from '@/features/inspectionTemplates/model/inspection-template-form-schema'
import type {
  InspectionTemplateItem,
  InspectionTemplateSection,
  UpdateInspectionTemplateItemDto,
  UpdateInspectionTemplateSectionDto,
} from '@/features/inspectionTemplates/model/types'
import type { ReportRowDirty } from '@/shared/forms/use-dirty-rows'

type Direction = -1 | 1

type MoveButtonsProps = { index: number; count: number; busy?: boolean; onMove: (direction: Direction) => void }

function MoveButtons({ index, count, busy, onMove }: MoveButtonsProps) {
  return (
    <>
      <Button type="button" size="sm" variant="outline" disabled={index === 0 || busy} onClick={() => onMove(-1)}>
        Subir
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={index === count - 1 || busy} onClick={() => onMove(1)}>
        Bajar
      </Button>
    </>
  )
}

/** Una sección de la plantilla de inspección con sus puntos: cada sección y cada punto, con su formulario. */
export function InspectionTemplateSectionRow({
  section,
  index,
  count,
  busy,
  onUpdateSection,
  onMoveSection,
  onDeleteSection,
  onUpdateItem,
  onMoveItem,
  onDeleteItem,
  onCreateItem,
  onError,
  onDirtyChange,
}: {
  section: InspectionTemplateSection
  index: number
  count: number
  /** Hay un reordenado en curso: se bloquean los botones de orden. */
  busy?: boolean
  onUpdateSection: (sectionId: string, payload: UpdateInspectionTemplateSectionDto) => Promise<InspectionTemplateSection>
  onMoveSection: (index: number, direction: Direction) => void
  onDeleteSection: (sectionId: string) => void
  onUpdateItem: (itemId: string, payload: UpdateInspectionTemplateItemDto) => Promise<InspectionTemplateItem>
  onMoveItem: (section: InspectionTemplateSection, index: number, direction: Direction) => void
  onDeleteItem: (itemId: string) => void
  onCreateItem: (section: InspectionTemplateSection) => void
  onError: (message: string) => void
  onDirtyChange: ReportRowDirty
}) {
  const items = section.items ?? []

  return (
    <div className="rounded-xl border p-4">
      <InspectionTemplateRowForm
        rowId={`section:${section.id}`}
        row={section}
        schema={inspectionSectionSchema}
        limits={{ title: L.sectionTitle, description: L.sectionDescription }}
        noun="sección"
        onUpdate={(payload) => onUpdateSection(section.id, payload)}
        onError={onError}
        onDirtyChange={onDirtyChange}
        actions={
          <>
            <MoveButtons index={index} count={count} busy={busy} onMove={(direction) => onMoveSection(index, direction)} />
            <Button type="button" size="sm" variant="destructive" onClick={() => onDeleteSection(section.id)}>
              Eliminar
            </Button>
          </>
        }
      />

      <div className="mt-4 space-y-3">
        {items.map((item, itemIndex) => (
          <InspectionTemplateRowForm
            key={item.id}
            rowId={`item:${item.id}`}
            row={item}
            schema={inspectionItemSchema}
            limits={{ title: L.itemTitle, description: L.itemDescription }}
            noun="punto"
            onUpdate={(payload) => onUpdateItem(item.id, payload)}
            onError={onError}
            onDirtyChange={onDirtyChange}
            actions={
              <>
                <MoveButtons
                  index={itemIndex}
                  count={items.length}
                  busy={busy}
                  onMove={(direction) => onMoveItem(section, itemIndex, direction)}
                />
                <Button type="button" size="sm" variant="destructive" onClick={() => onDeleteItem(item.id)}>
                  Eliminar
                </Button>
              </>
            }
          />
        ))}

        <Button type="button" size="sm" variant="outline" onClick={() => onCreateItem(section)}>
          Añadir ítem
        </Button>
      </div>
    </div>
  )
}
