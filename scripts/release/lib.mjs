// Utilidades compartidas de los scripts de release (sin dependencias).

const SEMVER_RE = /^v(\d+)\.(\d+)\.(\d+)$/;

/** Parsea `vX.Y.Z`. Devuelve `[major, minor, patch]` o `null` si no es semver estricto. */
export function parseSemver(tag) {
  const m = typeof tag === 'string' ? SEMVER_RE.exec(tag) : null;
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Compara dos tags `vX.Y.Z` (<0, 0, >0). Lanza si alguno no es semver. */
export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) throw new Error(`Versión no válida: ${!pa ? a : b} (se espera vX.Y.Z)`);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

/** Quita de la lista lo que no sea `vX.Y.Z` y la ordena por semver ascendente. */
export function sortTags(tags) {
  return tags.filter((t) => parseSemver(t)).sort(compareSemver);
}

/** Lee `--clave valor` y `--bandera` de argv. */
export function parseArgs(argv, { flags = [] } = {}) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new Error(`Argumento inesperado: ${a}`);
    const key = a.slice(2);
    if (flags.includes(key)) {
      out[key] = true;
    } else {
      const value = argv[++i];
      if (value === undefined) throw new Error(`Falta el valor de ${a}`);
      out[key] = value;
    }
  }
  return out;
}
