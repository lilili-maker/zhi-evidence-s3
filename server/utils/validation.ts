export function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function text(value: unknown, max = 500): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function modelProse(value: unknown, max = 500): string {
  // Report hyperlinks are created only by resolving validated evidence IDs.
  return text(value, max * 2)
    .replace(/\[([^\]\r\n]+)\]\([^\r\n)]*\)/g, "$1")
    .replace(/\b(?:https?:\/\/|www\.)[^\s<>()]+/gi, "")
    .trim()
    .slice(0, max);
}

export function strings(value: unknown, count: number, max = 500): string[] {
  return [...new Set(list(value).map((value) => text(value, max)).filter(Boolean))].slice(0, count);
}

export function ids(value: unknown, allowed: ReadonlySet<string>): string[] {
  return strings(value, 20).filter((id) => allowed.has(id));
}
