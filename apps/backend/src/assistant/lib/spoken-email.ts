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
