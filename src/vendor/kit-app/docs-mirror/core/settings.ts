// vendored from obsidian-kit@0.173.0, src/apps/docs-mirror/core/settings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { check, oneOf, validateSettings, type FieldCheck } from "../../../kit/settings_schema";
import { PSEUDONYMIZE_MODES, type PseudonymizeMode } from "../../../kit/pseudonymize-mode";

export interface DocsMirrorSettings {
  /** Glob-Muster relativ zur Wurzel, die Quellordner bestimmen (z. B. `**\/docs`). */
  patterns: string[];
  /** Ordner- und Dateinamen, die nie gespiegelt werden. */
  excludedNames: string[];
  /** Dateitypen ohne Punkt, klein. */
  extensions: string[];
  includeDotFolders: boolean;
  maxFileBytes: number;
  maxTotalBytes: number;
  /** Ab dieser Anzahl zu löschender Dateien UND dem Prozentwert wird gefragt. */
  deleteThresholdFiles: number;
  deleteThresholdPercent: number;
  syncOnStart: boolean;
  /** Dateien, die eine neue Befehlsform (`<% … %>`) mitbringen, ohne Freigabe schreiben. */
  copyCommands: boolean;
  /** Markdown-Dateien vor dem Schreiben durch das Plugin `pseudonymizer` im Ziel-Vault schicken: Aus / Wenn verfügbar / Verlangt. */
  pseudonymize: PseudonymizeMode;
}

/** Ein Megabyte, Basis 1000 wie formatBytes aus code-kit, das die Größen im Plan zeigt (das Feld und die Anzeige rechnen gleich). */
export const MB = 1000 * 1000;

/** Vorgaben bis 0.x in Basis 1024: ein unveränderter alter Wert wird zur neuen Vorgabe, damit das Feld 5 und 1000 zeigt statt 5,24 und 1073,74. */
const LEGACY_BYTE_DEFAULTS: ReadonlyMap<number, number> = new Map([[5 * 1024 * 1024, 5 * MB], [1024 * 1024 * 1024, 1000 * MB]]);

export const DEFAULT_SETTINGS: DocsMirrorSettings = {
  patterns: ["**/docs"],
  excludedNames: ["node_modules", ".git", "dist", "build", "__pycache__", ".venv"],
  extensions: ["md", "canvas", "base", "png", "jpg", "jpeg", "gif", "svg", "webp", "pdf"],
  includeDotFolders: false,
  maxFileBytes: 5 * MB,
  maxTotalBytes: 1000 * MB,
  deleteThresholdFiles: 20,
  deleteThresholdPercent: 20,
  syncOnStart: false,
  copyCommands: false,
  pseudonymize: "off",
};

/** Trimmt, entfernt Leeres und Doppeltes, behält die Reihenfolge. */
function cleanItems(items: Iterable<string>): string[] {
  const out: string[] = [];
  for (const x of items) {
    const item = x.trim();
    if (item !== "" && !out.includes(item)) out.push(item);
  }
  return out;
}

function list(raw: unknown, fallback: string[]): string[] {
  if (!Array.isArray(raw)) return fallback.slice();
  const out = cleanItems(raw.filter((x): x is string => typeof x === "string"));
  return out.length > 0 ? out : fallback.slice();
}

const listField: FieldCheck<string[]> = (raw, fallback) => list(raw, fallback);
const inRange = (min: number, max = Number.MAX_SAFE_INTEGER): FieldCheck<number> =>
  check<number>((v) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max);
const bytesField: FieldCheck<number> = (raw, fallback) => inRange(1)(typeof raw === "number" ? (LEGACY_BYTE_DEFAULTS.get(raw) ?? raw) : raw, fallback);

/** Jedes Feld prüft sich selbst (code-kit validateSettings), damit ein kaputtes Feld nur sich zurücksetzt (CORE-DATA-01). */
export function loadSettings(raw: unknown): DocsMirrorSettings {
  return validateSettings(DEFAULT_SETTINGS, raw, {
    patterns: listField,
    excludedNames: listField,
    extensions: listField,
    maxFileBytes: bytesField,
    maxTotalBytes: bytesField,
    deleteThresholdFiles: inRange(0),
    deleteThresholdPercent: inRange(0, 100),
    pseudonymize: oneOf<PseudonymizeMode>(PSEUDONYMIZE_MODES),
  });
}
