// vendored from obsidian-kit@0.135.0, src/apps/docs-mirror/obsidian/device-state.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { App } from "obsidian";
import { parseManifest, type Manifest } from "../core/manifest";
import { parseRunInfo, type RunInfo } from "../core/run-info";
import { createDeviceStore, type DeviceWriteResult } from "../../../kit-obsidian/device-store";
import type { DeviceState } from "../core/runner";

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
export function createDeviceState(app: App, pluginId: string, opts: DeviceStateOptions = {}): DeviceState & { setRoot(root: string): void; manifestSize(): number } {
  const store = createDeviceStore(app, pluginId, { separator: ":" });
  const text = (v: string | null): string | null => (v === "" ? null : v);
  const json = (v: unknown): string | null => (v === null ? null : JSON.stringify(v));
  const parseJson = (raw: unknown): unknown => {
    if (typeof raw !== "string") return undefined;
    try { return JSON.parse(raw) as unknown; } catch { return undefined; }
  };
  const root = store.value<string>("root", { fallback: "", parse: (v) => (typeof v === "string" ? v : undefined), store: text });
  const manifest = store.value<Manifest | null>("manifest", {
    fallback: null,
    parse: (raw) => {
      const v = parseJson(raw);
      return typeof v === "object" && v !== null && !Array.isArray(v) ? parseManifest(v).manifest : undefined;
    },
    store: json,
  });
  const fingerprint = store.value<string | null>("fingerprint", { fallback: null, parse: (v) => (typeof v === "string" ? v : undefined), store: text });
  const last = store.value<RunInfo | null>("last", { fallback: null, parse: (raw) => parseRunInfo(parseJson(raw)) ?? undefined, store: json });
  const must = (r: DeviceWriteResult): void => { if (!r.ok) throw new Error(r.message); };

  return {
    setRoot(value) {
      root.set(value);
    },
    manifestSize() {
      return Object.keys(manifest.get() ?? {}).length;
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
