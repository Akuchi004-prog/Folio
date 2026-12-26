import type { Book } from "./model.ts";

export type Reconcile = "ignore" | "push" | "pull" | "conflict" | "adopt";
export function reconcile(
  localHash: string | undefined,
  remoteHash: string | undefined,
  remoteRevision: string | undefined,
  baseline?: { hash: string; remoteRevision: string },
): Reconcile {
  if (!localHash) return remoteHash ? "pull" : "ignore";
  if (!remoteHash) return "push"; // new local book
  if (localHash === remoteHash) return "adopt"; // same content, including a push completed before response
  if (!baseline) return "conflict"; // independent copies with the same ID: preserve both
  const localChanged = baseline.hash !== localHash;
  const remoteChanged = baseline.remoteRevision !== remoteRevision;
  if (localChanged && remoteChanged) return "conflict";
  if (localChanged) return "push";
  if (remoteChanged) return "pull";
  return "conflict";
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.keys(value)
        .sort()
        .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
        .map(
          (k) =>
            JSON.stringify(k) +
            ":" +
            canonical((value as Record<string, unknown>)[k]),
        )
        .join(",") +
      "}"
    );
  return JSON.stringify(value) ?? "null";
}
export async function bookHash(book: Book) {
  // Opening / flipping a page must not create unnecessary sync conflicts.
  const { version, revision, opened, last, ...content } = book;
  const bytes = new TextEncoder().encode(canonical(content));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
