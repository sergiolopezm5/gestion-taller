/**
 * Correos dictados ("juan arroba gmail punto com", "ana punto ruiz arroba taller punto es"):
 * se pasan a su forma escrita para que `tokenizePersonalData` los reconozca como [CORREO_n].
 * Solo cuando forman un correo plausible (palabra, arroba, dominio y terminación conocida);
 * una "arroba" suelta en otra frase no se toca. Determinista y sin IA.
 */
const SPOKEN_EMAIL =
  /\b([a-z0-9_-]+(?:\s+punto\s+[a-z0-9_-]+)*)\s+arroba\s+([a-z0-9-]+(?:\s+punto\s+[a-z0-9-]+)*)\s+punto\s+(com|es|net|org|eu|info|cat|gal|eus|io)\b/gi;

const dots = (value: string) => value.replace(/\s+punto\s+/gi, '.');

export function replaceSpokenEmails(text: string): string {
  return text.replace(
    SPOKEN_EMAIL,
    (_m, local: string, domain: string, tld: string) =>
      `${dots(local)}@${dots(domain)}.${tld.toLowerCase()}`,
  );
}

const WRITTEN_EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/g;

/**
 * Dónde hay un correo en el texto original, dictado («juan arroba gmail punto com») o escrito.
 * No altera `replaceSpokenEmails`.
 */
export function locateEmails(text: string): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  for (const re of [SPOKEN_EMAIL, WRITTEN_EMAIL])
    for (const m of text.matchAll(new RegExp(re.source, re.flags)))
      found.push([m.index, m.index + m[0].length]);
  found.sort((a, b) => a[0] - b[0]);
  // Los dos patrones pueden ver el mismo correo: se unen los que se pisan.
  const merged: Array<[number, number]> = [];
  for (const [start, end] of found) {
    const last = merged[merged.length - 1];
    if (last && start < last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}
