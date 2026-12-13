import { AgendaEventType } from '@prisma/client';

/** Matrícula española actual (1234 ABC) o antigua (M 1234 AB). */
const MODERN_PLATE = /\b(\d{4})[\s-]?([BCDFGHJKLMNPRSTVWXYZ]{3})\b/i;
const OLD_PLATE = /\b([A-Z]{1,2})[\s-]?(\d{4})[\s-]?([A-Z]{1,2})\b/i;
const PHONE = /(?:\+?34[\s-]?)?([6789]\d{2}[\s-]?\d{3}[\s-]?\d{3})\b/;

const WORKSHOP_WORDS = [
  'taller',
  'revisión',
  'revision',
  'aceite',
  'frenos',
  'freno',
  'pastillas',
  'discos',
  'itv',
  'neumático',
  'neumatico',
  'ruedas',
  'rueda',
  'embrague',
  'distribución',
  'distribucion',
  'diagnosis',
  'diagnóstico',
  'diagnostico',
  'coche',
  'moto',
  'furgoneta',
  'presupuesto',
  'batería',
  'bateria',
  'amortiguadores',
  'filtro',
  'mantenimiento',
  'reparación',
  'reparacion',
  'chapa',
  'pintura',
  'escape',
  'motor',
  'cambio',
  'alineado',
  'equilibrado',
  'aire acondicionado',
];

const RULES: Array<{ type: AgendaEventType; words: string[] }> = [
  {
    type: AgendaEventType.CLOSURE,
    words: ['festivo', 'cerrado', 'cierre', 'puente'],
  },
  {
    type: AgendaEventType.ABSENCE,
    words: [
      'vacaciones',
      'ausencia',
      'baja',
      'día libre',
      'dia libre',
      'libre',
    ],
  },
  {
    type: AgendaEventType.MEDICAL,
    words: [
      'médico',
      'medico',
      'dentista',
      'hospital',
      'cita médica',
      'fisio',
      'analítica',
      'analitica',
    ],
  },
  {
    type: AgendaEventType.COURSE,
    words: ['curso', 'formación', 'formacion', 'webinar', 'feria'],
  },
];

export type Classification = {
  kind: 'APPOINTMENT' | 'EVENT';
  eventType: AgendaEventType;
  plate: string | null;
  phone: string | null;
  confidence: 'high' | 'medium' | 'low';
};

export function normalizePlate(value: string) {
  return value.replace(/[\s-]/g, '').toUpperCase();
}

export function extractPlate(text: string): string | null {
  const modern = text.match(MODERN_PLATE);
  if (modern) return `${modern[1]}${modern[2]}`.toUpperCase();
  const old = text.match(OLD_PLATE);
  if (old && !/^\d+$/.test(old[1]))
    return `${old[1]}${old[2]}${old[3]}`.toUpperCase();
  return null;
}

export function extractPhone(text: string): string | null {
  const match = text.match(PHONE);
  return match ? match[1].replace(/[\s-]/g, '') : null;
}

/** Propone si un evento del calendario es una cita de taller o un evento (médico, vacaciones…). */
export function classifyCalendarEvent(
  title: string,
  description: string | null,
): Classification {
  const text = `${title} ${description ?? ''}`;
  const lower = text.toLowerCase();
  const plate = extractPlate(text);
  const phone = extractPhone(text);
  for (const rule of RULES) {
    if (rule.words.some((word) => lower.includes(word))) {
      return {
        kind: 'EVENT',
        eventType: rule.type,
        plate,
        phone,
        confidence: plate ? 'low' : 'high',
      };
    }
  }
  if (plate)
    return {
      kind: 'APPOINTMENT',
      eventType: AgendaEventType.WORK,
      plate,
      phone,
      confidence: 'high',
    };
  if (WORKSHOP_WORDS.some((word) => lower.includes(word))) {
    return {
      kind: 'APPOINTMENT',
      eventType: AgendaEventType.WORK,
      plate: null,
      phone,
      confidence: 'medium',
    };
  }
  return {
    kind: 'EVENT',
    eventType: AgendaEventType.PERSONAL,
    plate: null,
    phone,
    confidence: 'low',
  };
}
