// vendored from obsidian-kit@0.173.0, src/apps/docs-mirror/obsidian/device-state.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { DeviceState, Manifest, RunInfo } from "../core/types";
import { parseMirrorManifest } from "../../../kit/mirror-manifest";
import { parseMirrorRunInfo } from "../../../kit/mirror-run";
import type { App } from "obsidian";
import { createDeviceStore, deviceJson, type DeviceWriteResult } from "../../../kit-obsidian/device-store";

/** Ab dieser serialisierten Größe meldet der Zustand ein zu großes Manifest (localStorage ist klein). */
export const MANIFEST_WARN_BYTES = 2 * 1024 * 1024;

export interface DeviceStateOptions {
  /** Wird mit der Größe in Bytes gerufen, wenn das gespeicherte Manifest `MANIFEST_WARN_BYTES` überschreitet. */
  onLargeManifest?: (bytes: number) => void;
}

/** Gerätelokaler Zustand über obsidian-kit `createDeviceStore` (je Vault und Gerät, nie im Sync), Trenner `:` wie seit 0.1.0: kein gespeicherter Wert verwaist.
 *  Manifest und letzter Lauf liegen als JSON-Text, damit ein defekter Wert zu `null` wird statt den Start zu brechen (der Kit-Speicher meldet ihn als Befund).
 *  Lesen fängt Würfe (Kit). `save` wirft bewusst bei einem Schreibfehler (Speicher voll) oder einem Wert, den Obsidian nicht behielt: der Runner meldet ihn
 *  als Fehler (`trySave`); das ist der benannte Unterschied als Ergebniswert (`if (!r.ok) throw`), kein zweiter Baustein. Ein leerer Text wird als „nichts“
 *  gespeichert, denn Obsidian verwirft `""` ohnehin. */
export function createDeviceState(app: App, pluginId: string, opts: DeviceStateOptions = {}): DeviceState & { setRoot(root: string): void; manifestSize(): number; forgetChecks(): void; approved(path: string, sourceHash: string): boolean; approve(entries: readonly (readonly [string, string])[]): void } {
  const store = createDeviceStore(app, pluginId, { separator: ":" });
  const text = (v: string | null): string | null => (v === "" ? null : v);
  const root = store.value<string>("root", { fallback: "", parse: (v) => (typeof v === "string" ? v : undefined), store: text });
  const manifest = store.value("manifest", deviceJson<Manifest | null>(null, (v) =>
    typeof v === "object" && v !== null && !Array.isArray(v) ? parseMirrorManifest(v).manifest : undefined));
  const fingerprint = store.value<string | null>("fingerprint", { fallback: null, parse: (v) => (typeof v === "string" ? v : undefined), store: text });
  const last = store.value("last", deviceJson<RunInfo | null>(null, (v) => parseMirrorRunInfo(v) ?? undefined));
  // Freigaben neuer Befehle: je Zielpfad der SHA-256 der Quelldatei, für die sie gilt; ein anderer Inhalt braucht eine neue.
  const approvals = store.value("approvals", deviceJson<Record<string, string>>({}, (v) =>
    typeof v === "object" && v !== null && !Array.isArray(v) && Object.values(v).every((h) => typeof h === "string") ? (v as Record<string, string>) : undefined));
  const must = (r: DeviceWriteResult): void => { if (!r.ok) throw new Error(r.message); };

  return {
    setRoot(value) {
      root.set(value);
    },
    manifestSize() {
      return Object.keys(manifest.get() ?? {}).length;
    },
    approved(path, sourceHash) {
      const all = approvals.get();
      return Object.hasOwn(all, path) && all[path] === sourceHash;
    },
    approve(entries) {
      must(approvals.set({ ...approvals.get(), ...Object.fromEntries(entries) }));
    },
    forgetChecks() {
      // Ohne Prüfvermerk prüft der nächste Lauf jede Datei erneut: die Tabelle des Pseudonymizers kennt inzwischen mehr Namen.
      const entries = manifest.get();
      if (entries === null) return;
      must(manifest.set(Object.fromEntries(Object.entries(entries).map(([path, { checked: _checked, ...rest }]) => [path, rest]))));
    },
    load() {
      return Promise.resolve({ root: root.get(), manifest: manifest.get(), fingerprint: fingerprint.get(), last: last.get() });
    },
    save(p) {
      if (p.manifest !== undefined) {
        const bytes = new TextEncoder().encode(JSON.stringify(p.manifest)).length;
        if (bytes > MANIFEST_WARN_BYTES) opts.onLargeManifest?.(bytes);
        must(manifest.set(p.manifest));
      }
      if (p.fingerprint !== undefined) must(fingerprint.set(p.fingerprint));
      if (p.last !== undefined) must(last.set(p.last));
      return Promise.resolve();
    },
  };
}
