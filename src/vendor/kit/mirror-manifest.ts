// vendored from code-kit@0.145.0, src/ts/pure/mirror-manifest.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** One-way mirror, the manifest: what the mirror has written, per device. Only entries in it may ever be deleted. A broken entry is dropped and
 *  counted, never thrown. Pure. Origin: obsidian-kit `apps/docs-mirror/core/manifest.ts` (Welle 48). */
import { checkRelPath } from "./rel-path";

/** How far a written file went through the privacy check; missing = never. */
export type MirrorCheckLevel = "full" | "partial";

/** Gerätelokales MirrorManifest: was das Plugin gespiegelt hat. Nur Einträge darin darf das Plugin löschen. */
export interface MirrorManifestEntry {
  /** Pfad im Vault (relativ zum Zielordner), gleich dem Schlüssel. */
  path: string;
  srcSize: number;
  srcMtime: number;
  size: number;
  mtime: number;
  /** Hash der QUELLE (damit vergleicht der MirrorPlan die Quelle). */
  hash: string;
  /** Hash dessen, was im Vault steht, nur wenn er von `hash` abweicht (pseudonymisiert). Fehlt er, gilt `hash` (auch für alte Manifeste). */
  vaultHash?: string;
  /** Wie weit die Datei durch den Pseudonymizer ging; fehlt = nie (Klartext). */
  checked?: MirrorCheckLevel;
}

export type MirrorManifest = Record<string, MirrorManifestEntry>;

function count(x: unknown): x is number {
  return typeof x === "number" && Number.isFinite(x) && x >= 0;
}

function isEntry(key: string, e: unknown): e is MirrorManifestEntry {
  if (typeof e !== "object" || e === null || Array.isArray(e)) return false;
  const o = e as Record<string, unknown>;
  return (
    typeof o.path === "string" && o.path !== "" && o.path === key &&
    key !== "__proto__" && checkRelPath(o.path).ok && o.path === o.path.normalize("NFC") &&
    count(o.srcSize) && count(o.srcMtime) && count(o.size) && count(o.mtime) &&
    typeof o.hash === "string" && o.hash !== ""
  );
}

/** Defekte Einträge werden verworfen und gezählt; wirft nie. */
export function parseMirrorManifest(raw: unknown): { manifest: MirrorManifest; dropped: number } {
  const manifest: MirrorManifest = {};
  let dropped = 0;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { manifest, dropped };
  for (const [key, e] of Object.entries(raw)) {
    if (isEntry(key, e)) {
      manifest[key] = {
        path: e.path, srcSize: e.srcSize, srcMtime: e.srcMtime, size: e.size, mtime: e.mtime, hash: e.hash,
        ...(typeof e.vaultHash === "string" && e.vaultHash !== "" ? { vaultHash: e.vaultHash } : {}),
        ...(e.checked === "full" || e.checked === "partial" ? { checked: e.checked } : {}),
      };
    } else dropped++;
  }
  return { manifest, dropped };
}
