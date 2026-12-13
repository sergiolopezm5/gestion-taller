import { Transform } from 'class-transformer';

export function normalizeString(value: unknown): string {
  return String(value ?? '').trim();
}

export function normalizeNullableString(
  value: unknown,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;

  const normalized = String(value).trim();
  return normalized === '' ? null : normalized;
}

export function TrimmedString() {
  return Transform(({ value }) => normalizeString(value));
}

export function NullableTrimmedString() {
  return Transform(({ value }) => normalizeNullableString(value));
}
