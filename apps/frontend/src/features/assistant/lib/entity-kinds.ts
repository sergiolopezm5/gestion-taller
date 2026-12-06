import {
  CalendarCheck,
  Calendar,
  Car,
  CircleDot,
  ClipboardList,
  Clock,
  Euro,
  Phone,
  HardHat,
  Hash,
  Package,
  StickyNote,
  Timer,
  User,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import type { DraftEntity, EntityKind } from '@/features/assistant/model/types'
import type { EntityTone } from '@/shared/ui/entity-badge'


export interface EntityKindInfo {
  tone: EntityTone
  icon: LucideIcon
  label: string
}

/** Mapa cerrado tipo → color + icono + etiqueta (maqueta aprobada de T-0027b). Icono + texto siempre: el color solo no basta. */
export const ENTITY_KINDS: Record<EntityKind, EntityKindInfo> = {
  PLATE: { tone: 1, icon: Car, label: 'Matrícula' },
  WORK_ORDER: { tone: 1, icon: ClipboardList, label: 'Orden' },
  DAY: { tone: 2, icon: Calendar, label: 'Día' },
  TIME: { tone: 2, icon: Clock, label: 'Hora' },
  JOB: { tone: 3, icon: Wrench, label: 'Trabajo' },
  DURATION: { tone: 4, icon: Timer, label: 'Duración' },
  QUANTITY: { tone: 5, icon: Hash, label: 'Cantidad' },
  MATERIAL: { tone: 5, icon: Package, label: 'Material' },
  PERSON: { tone: 6, icon: User, label: 'Persona' },
  PHONE: { tone: 6, icon: Phone, label: 'Teléfono' },
  MECHANIC: { tone: 7, icon: HardHat, label: 'Mecánico' },
  STATUS: { tone: 8, icon: CircleDot, label: 'Estado' },
  APPOINTMENT: { tone: 8, icon: CalendarCheck, label: 'Cita' },
  NOTE: { tone: 'neutral', icon: StickyNote, label: 'Nota' },
  RATE: { tone: 'neutral', icon: Euro, label: 'Tarifa' },
}

/** Información del tipo; uno desconocido (el backend añade tipos) sale como dato neutro. */
export function entityKindInfo(kind: string): EntityKindInfo {
  return (ENTITY_KINDS as Record<string, EntityKindInfo | undefined>)[kind] ?? { tone: 'neutral', icon: CircleDot, label: 'Dato' }
}

/** Valor que se muestra: el actual, o «Sin indicar» si falta. */
export function entityValue(entity: Pick<DraftEntity, 'label'>): string {
  return entity.label ?? 'Sin indicar'
}

/** Texto para lectores de pantalla: «Matrícula: 7958 BDD. Editado. Pulsa para editar.». */
export function entityAriaLabel(
  entity: Pick<DraftEntity, 'kind' | 'label' | 'status'> & Partial<Pick<DraftEntity, 'edited' | 'source' | 'empty'>>,
  editable = true,
): string {
  const { label } = entityKindInfo(entity.kind)
  const pending = entity.status === 'DOUBT' && entity.label === null
  const value = pending ? 'falta elegirlo' : entityValue(entity)
  const origin = entity.edited ? ' Editado.' : entity.source === 'INFERRED' && !entity.empty ? ' Deducido.' : ''
  const warning = entity.status === 'WARNING' ? ' Tiene un aviso.' : ''
  const action = editable ? (pending ? ' Pulsa para elegir.' : ' Pulsa para editar.') : ''
  return `${label}: ${value}.${origin}${warning}${action}`
}

/** Título del panel de edición: «Día y hora» para los dos, «Trabajos» cuando se editan todos a la vez. */
export function entityEditorTitle(entity: Pick<DraftEntity, 'id' | 'kind'>): string {
  if (entity.kind === 'DAY' || entity.kind === 'TIME') return 'Día y hora'
  if ((entity.kind === 'JOB' || entity.kind === 'DURATION') && /\.jobs(\.\d+)?$|\.jobs\.\d+\./.test(entity.id)) return 'Trabajos'
  return entityKindInfo(entity.kind).label
}
