import { createHash } from 'node:crypto';

/** Palabras que no aportan al comparar trabajos ("cambio de las pastillas" ≈ "cambiar pastillas"). */
const STOP_WORDS = new Set([
  'de',
  'del',
  'la',
  'las',
  'el',
  'los',
  'y',
  'e',
  'o',
  'u',
  'a',
  'al',
  'en',
  'con',
  'por',
  'para',
  'un',
  'una',
  'unos',
  'unas',
  'lo',
  'su',
  'sus',
  'se',
  'que',
  'cambio',
  'cambiar',
  'sustitucion',
  'sustituir',
  'reemplazo',
  'reemplazar',
  'revisar',
  'comprobar',
  'montar',
  'montaje',
  'poner',
  'nuevo',
  'nueva',
  'nuevos',
  'nuevas',
]);

/** Sinónimos frecuentes en el taller, para que cuenten como el mismo trabajo. */
const SYNONYMS: Record<string, string> = {
  pastilla: 'pastillas',
  disco: 'discos',
  neumatico: 'neumaticos',
  rueda: 'neumaticos',
  ruedas: 'neumaticos',
  cubiertas: 'neumaticos',
  amortiguador: 'amortiguadores',
  filtros: 'filtro',
  delantera: 'delanteros',
  delanteras: 'delanteros',
  delantero: 'delanteros',
  trasera: 'traseros',
  traseras: 'traseros',
  trasero: 'traseros',
  diagnostico: 'diagnosis',
  revision: 'mantenimiento',
  bujia: 'bujias',
  correa: 'distribucion',
  kit: '',
  aa: 'aire',
};

export function stripAccents(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function jobTokens(value: string): string[] {
  const words = stripAccents(value.toLowerCase())
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => SYNONYMS[word] ?? word)
    .filter((word) => word && !STOP_WORDS.has(word) && word.length > 1);
  return [...new Set(words)].sort();
}

/** Nombre normalizado: tokens significativos ordenados. */
export function normalizeJobName(value: string) {
  return jobTokens(value).join(' ');
}

/** Parecido entre dos trabajos (Jaccard de tokens, 0–1). */
export function jobSimilarity(a: string[], b: string[]) {
  if (a.length === 0 || b.length === 0) return 0;
  const setB = new Set(b);
  const shared = a.filter((token) => setB.has(token)).length;
  return shared / (a.length + b.length - shared);
}

export type VehicleProfile = {
  brand: string | null;
  model: string | null;
  year: number | null;
  engine: string | null;
  fuel: string | null;
  km: number | null;
};

export function normalizeLabel(value: string | null | undefined) {
  const text = stripAccents((value ?? '').toLowerCase())
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return text || null;
}

/** Huella estable de trabajo + vehículo (para la caché de la IA). Sin datos personales. */
export function estimateFingerprint(jobName: string, vehicle: VehicleProfile) {
  const yearBucket = vehicle.year ? Math.floor(vehicle.year / 5) * 5 : '';
  const raw = [
    normalizeJobName(jobName),
    normalizeLabel(vehicle.brand),
    normalizeLabel(vehicle.model),
    normalizeLabel(vehicle.engine),
    vehicle.fuel ?? '',
    yearBucket,
  ].join('|');
  return createHash('sha1').update(raw).digest('hex');
}

export const PLATE =
  /\b\d{4}[\s-]?[BCDFGHJKLMNPRSTVWXYZ]{3}\b|\b[A-Z]{1,2}[\s-]?\d{4}[\s-]?[A-Z]{1,2}\b/gi;
export const PHONE = /(?:\+?\d[\s-]?){9,}/g;
export const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/g;

/** Quita matrículas, teléfonos y correos antes de enviar texto a la IA. */
export function sanitizeForAi(
  value: string | null | undefined,
  maxLength = 300,
) {
  if (!value) return '';
  return value
    .replace(EMAIL, '[correo]')
    .replace(PHONE, '[teléfono]')
    .replace(PLATE, '[matrícula]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export type PersonalDataMap = Record<string, string>;

const plateKey = (value: string) => value.replace(/[\s-]/g, '').toUpperCase();
const nameKey = (value: string) =>
  stripAccents(value.toLowerCase()).replace(/\s+/g, ' ').trim();
const phoneKey = (value: string) => value.replace(/[\s.\-()]/g, '');

/**
 * Patrones propios de la tokenización (más amplios que PHONE, que usa `sanitizeForAi`):
 * teléfonos con separadores espacio, punto, guion o paréntesis ("600.123.456", "(600) 12 34 56",
 * "+34 600-12-34-56") y DNI/NIE ("12345678Z", "X1234567L", con espacio o guion).
 */
export const PHONE_TOKEN = /(?:\+?\(?\d[\s.\-()]{0,2}){9,}/g;
export const DNI_TOKEN = /\b(?:\d{8}|[XYZ][\s-]?\d{7})[\s-]?[A-Z]\b/gi;

/**
 * Sustituye matrículas, teléfonos, DNI/NIE y correos por marcadores numerados
 * ([MATRICULA_1], [TELEFONO_1], [DNI_1], [CORREO_1]) para enviar el texto a la IA.
 * `map` permite reinyectar los valores originales en la respuesta.
 * También el nombre del cliente que sigue a un disparador ("a nombre de Luis García" → [NOMBRE_1],
 * ver `NAME_TRIGGER`). Heurística: un nombre dicho sin disparador ("apunta a Luis García") NO se detecta.
 * Los teléfonos dictados con palabras se normalizan antes (`replaceSpokenPhones` en el asistente).
 */
export function tokenizePersonalData(
  text: string,
  /** Matrículas sin formato español ya detectadas por el asistente: también van a `[MATRICULA_n]`. */
  extraPlates: string[] = [],
): { text: string; map: PersonalDataMap } {
  const map: PersonalDataMap = {};
  const seen = new Map<string, string>();
  const counters: Record<string, number> = {};
  const marker = (kind: string, raw: string, key: string) => {
    const id = `${kind}:${key}`;
    const known = seen.get(id);
    if (known) return known;
    counters[kind] = (counters[kind] ?? 0) + 1;
    const token = `[${kind}_${counters[kind]}]`;
    seen.set(id, token);
    map[token] = raw.trim();
    return token;
  };
  // Orden: correo, teléfono, matrícula (igual que sanitizeForAi).
  let out = text ?? '';
  for (const plate of extraPlates)
    if (plate)
      out = out.split(plate).join(marker('MATRICULA', plate, plateKey(plate)));
  out = out
    .replace(new RegExp(EMAIL.source, 'g'), (m) =>
      marker('CORREO', m, m.toLowerCase()),
    )
    .replace(new RegExp(DNI_TOKEN.source, 'gi'), (m) =>
      marker('DNI', m, m.replace(/[\s-]/g, '').toUpperCase()),
    )
    .replace(new RegExp(PHONE_TOKEN.source, 'g'), (m) => {
      const tail = /[\s.\-()]*$/.exec(m)?.[0] ?? '';
      const phone = m.slice(0, m.length - tail.length);
      return marker('TELEFONO', phone, phoneKey(phone)) + tail;
    })
    .replace(new RegExp(PLATE.source, 'gi'), (m) =>
      marker('MATRICULA', m, plateKey(m)),
    );
  // Los nombres van al final: los marcadores ya puestos cortan la captura ("[" no es letra).
  out = replaceNames(out, (raw) => marker('NOMBRE', raw, nameKey(raw)));
  return { text: out, map };
}

// ── Nombre del cliente ([NOMBRE_n]) ─────────────────────────────────────────────────────────────
// Disparadores fuertes: aceptan el nombre en minúsculas (el transcriptor a veces no capitaliza).
// "para", "apunta a" y "llamar a" son débiles: exige mayúscula inicial para no confundir "para cambio de aceite" con un nombre.
const NAME_TRIGGER =
  /(?<![\p{L}\p{N}])(?:(a\s+nombre\s+de|del\s+cliente|cliente|se\s+llama|contacto|de\s+parte\s+de|se[ñn]or[a]?|don|do[ñn]a)|(para|apunta\s+a|llamar\s+a))(?:\s*:\s*|\s+)/giu;
const NAME_WORD = /^[\p{L}][\p{L}'’-]*/u;
const NAME_MAX_WORDS = 4;

/** Palabras que nunca abren ni continúan un nombre (sin tildes, en minúscula). */
const NOT_NAME = new Set(
  (
    'el la los las un una unos unas de del al a en con por para que y e o u se su sus mi tu lo es esta este ' +
    'tiene nuevo nueva habitual antiguo particular final cuyo cuya quien como ' +
    'telefono tel tlf movil celular numero correo email mail matricula coche vehiculo moto furgoneta ' +
    'nombre apellido apellidos cliente contacto mecanico jefe taller ot orden trabajo cita fichaje hora horas minutos ' +
    'lunes martes miercoles jueves viernes sabado domingo hoy manana ayer pasado tarde mediodia noche semana ' +
    'mes dia dias proxima proximo siguiente atras delante abajo arriba ' +
    'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre ' +
    'uno dos tres cuatro cinco seis siete ocho nueve diez once doce ' +
    'cambio cambiar revision revisar reparar reparacion montar poner hacer arreglar diagnostico mantenimiento itv ' +
    'aceite filtro filtros freno frenos pastillas discos neumaticos ruedas embrague correa distribucion bateria ' +
    'alineado equilibrado aire acondicionado escape amortiguadores luces ' +
    'viene vendra trae llega llamo llama dice quiere pide necesita deja pasa pasara vuelve volvera ' +
    'urgente favor ya tambien ' +
    // T-0062: "cliente asignado", "cliente sin asignar", "cliente desconocido", "cliente todavía no"…
    'no sin asignado asignada asignar desconocido desconocida ninguno ninguna todavia aun'
  ).split(' '),
);

/**
 * El disparador va negado ("no tengo cliente", "sin cliente", "no hay ningún cliente"…): lo que
 * sigue no es un nombre (T-0062). Se mira solo el final del texto anterior al disparador.
 */
const NEGATED_BEFORE =
  /(?<![\p{L}\p{N}])(?:sin|ning[uú]n[oa]?|no(?:\s+(?:tengo|tiene|tenemos|tienen|hay|tenéis|teneis))?)(?:\s+(?:el|la|un|una|ning[uú]n[oa]?))?\s+$/iu;
const NEGATION_WINDOW = 40;

function isNegated(text: string, triggerAt: number): boolean {
  return NEGATED_BEFORE.test(
    text.slice(Math.max(0, triggerAt - NEGATION_WINDOW), triggerAt),
  );
}

/** Marcas de coche frecuentes: "para Seat Ibiza" es un vehículo, no una persona (solo con "para"). */
const CAR_BRANDS = new Set(
  (
    'seat ford opel renault peugeot citroen volkswagen vw audi bmw mercedes toyota nissan honda hyundai kia fiat ' +
    'skoda dacia mazda volvo mini suzuki jeep land rover lexus porsche tesla mitsubishi subaru alfa romeo cupra ' +
    'smart ds iveco man scania yamaha kawasaki ducati harley'
  ).split(' '),
);

const isCapitalized = (word: string) => /^\p{Lu}/u.test(word);

/**
 * Nombre (1-4 palabras, con "de", "del", "de la"… entre ellas) que sigue a un disparador.
 * Devuelve [inicio, fin) en `text` o `null` si no parece un nombre.
 */
function captureName(
  text: string,
  from: number,
  weak: boolean,
): [number, number] | null {
  let pos = from;
  let end = -1;
  let words = 0;
  let capitalized = false;
  let pendingConnector = false;
  let afterDe = false;
  while (words < NAME_MAX_WORDS) {
    const match = NAME_WORD.exec(text.slice(pos));
    if (!match) break;
    const word = match[0];
    const norm = stripAccents(word.toLowerCase());
    const isConnector =
      words > 0 &&
      (norm === 'de' ||
        norm === 'del' ||
        (afterDe && (norm === 'la' || norm === 'los' || norm === 'las')));
    if (isConnector) {
      // "de", "del", "de la": solo cuentan si después viene otra palabra del nombre.
      if (pendingConnector && !afterDe) break;
      afterDe = norm === 'de';
      pendingConnector = true;
    } else {
      if (NOT_NAME.has(norm)) break;
      if (words === 0 && weak && (!isCapitalized(word) || CAR_BRANDS.has(norm)))
        break;
      if (words === 0) capitalized = isCapitalized(word);
      // Si el nombre empezó con mayúscula, las demás palabras también ("Luis cambio" corta en "cambio").
      else if (capitalized && !isCapitalized(word)) break;
      words += 1;
      pendingConnector = false;
      afterDe = false;
      end = pos + word.length;
    }
    const sep = /^[ \t]+/.exec(text.slice(pos + word.length));
    if (!sep) break;
    pos += word.length + sep[0].length;
  }
  return end > from ? [from, end] : null;
}

function replaceNames(text: string, tokenize: (raw: string) => string): string {
  const edits: Array<[number, number]> = [];
  let last = 0;
  for (const m of text.matchAll(NAME_TRIGGER)) {
    const from = m.index + m[0].length;
    if (from < last) continue;
    if (isNegated(text, m.index)) continue;
    const span = captureName(text, from, !m[1]);
    if (!span) continue;
    edits.push(span);
    last = span[1];
  }
  let out = '';
  let cursor = 0;
  for (const [start, end] of edits) {
    out += text.slice(cursor, start) + tokenize(text.slice(start, end));
    cursor = end;
  }
  return out + text.slice(cursor);
}

/** Devuelve los valores originales en lugar de los marcadores. */
export function reinjectPersonalData(text: string, map: PersonalDataMap) {
  return text.replace(
    /\[(?:MATRICULA|TELEFONO|CORREO|DNI|NOMBRE)_\d+\]/g,
    (token) => map[token] ?? token,
  );
}

/** ¿El valor es exactamente un marcador generado por tokenizePersonalData? */
export function isPersonalDataMarker(value: string, map: PersonalDataMap) {
  return Object.prototype.hasOwnProperty.call(map, value.trim());
}

/** Palabras que suelen implicar subir el coche al elevador. */
const LIFT_WORDS = [
  'freno',
  'frenos',
  'pastillas',
  'discos',
  'neumatico',
  'neumaticos',
  'rueda',
  'ruedas',
  'embrague',
  'escape',
  'amortiguador',
  'amortiguadores',
  'suspension',
  'rotula',
  'rotulas',
  'transmision',
  'palier',
  'cardan',
  'aceite',
  'carter',
  'caja de cambios',
  'silentblock',
  'catalizador',
  'alineado',
  'equilibrado',
  'bajos',
  'tren delantero',
];

export function requiresLiftByRule(text: string) {
  const lower = stripAccents(text.toLowerCase());
  return LIFT_WORDS.some((word) => lower.includes(word));
}
