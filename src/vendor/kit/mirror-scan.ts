// vendored from code-kit@0.131.1, src/ts/pure/mirror-scan.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** One-way mirror of a folder tree, part 1: scan the source through a port. Depth first, patterns decide which folders count, collisions of the target
 *  paths are reported instead of resolved. Pure: the port does the I/O. Family: `mirror-manifest`, `mirror-plan`, `mirror-apply`, `mirror-run`, `mirror-vault`.
 *  Origin: obsidian-kit `apps/docs-mirror/core/scan.ts` (Welle 48); collision grouping is linear now (it copied the group per member). */
import { foldCase } from "./fold-case";
import { matchIgnore, parsePatterns, type IgnoreRule } from "./ignore";
import { splitFileName } from "./rel-path";

export interface MirrorSourceEntry {
  name: string;
  kind: "file" | "dir" | "symlink" | "other";
  size: number;
  mtime: number;
}

export type MirrorPrivacyMode = "off" | "if-available" | "required";

/** Which part of the source is mirrored. */
export interface MirrorScanSettings {
  /** Ignore-style patterns relative to the root that name the source folders (for example `**\/docs`). */
  patterns: string[];
  /** Folder and file names that are never mirrored. */
  excludedNames: string[];
  /** File types without the dot, lower case. */
  extensions: string[];
  includeDotFolders: boolean;
  maxFileBytes: number;
}

/** All settings of a mirror: scan, safeguards and the privacy switch. */
export interface MirrorSettings extends MirrorScanSettings {
  maxTotalBytes: number;
  /** A run asks before deleting from this number of files AND this percentage of the manifest. */
  deleteThresholdFiles: number;
  deleteThresholdPercent: number;
  pseudonymize: MirrorPrivacyMode;
}

/** Liest einen Ordner der Quelle (`rel` relativ zur Wurzel, "" = Wurzel); wirft, wenn `rel` fehlt. */
export interface MirrorSourcePort {
  readdir(rel: string): Promise<MirrorSourceEntry[]>;
}

export interface MirrorSourceFile {
  /** Relativ zur Wurzel, `/`-getrennt, NFC. */
  path: string;
  size: number;
  mtime: number;
}

export interface MirrorScanResult {
  /** `unreachable`: Wurzel nicht lesbar; `empty`: Wurzel lesbar, aber nichts zu spiegeln (Löschschutz). */
  state: "ok" | "unreachable" | "empty";
  files: MirrorSourceFile[];
  skipped: { symlinks: number; tooBig: number; otherType: number };
  /** Gruppen von Pfaden, die dasselbe Ziel ergäben (alle Mitglieder, keiner gewinnt). Die Mitglieder tragen die
   *  ORIGINALNAMEN der Quelle (vor NFC), damit eine NFD/NFC-Kollision im selben Ordner zwei unterscheidbare Pfade zeigt.
   *  Task 6 vergleicht zum Abgleich mit NFC und Kleinschreibung. */
  collisions: string[][];
  /** Ordner, deren `readdir` geworfen hat (NFC-Pfad). */
  unreadable: string[];
  /** true, sobald `unreadable` nicht leer ist. Task 6 darf bei incomplete keine Löschung ableiten;
   *  Manifest-Einträge unter einem unreadable-Präfix gelten als „nicht geprüft“. */
  incomplete: boolean;
  /** Muster, die die Kit-Engine nicht liest; der Scan läuft ohne sie weiter. */
  invalidPatterns: string[];
}

const nfc = (s: string): string => s.normalize("NFC");
/* Faltungsschlüssel für Kollisionen ist `foldCase` aus code-kit (NFC, dann klein, groß, klein). NFC im Schlüssel ist bewusst
 * redundant zu `walk` (Defense in Depth): die Kollisionslogik soll auch dann halten, wenn ein Aufrufer Rohpfade übergibt.
 * Zu viel falten kostet nur mehr `case-collision`-Konflikte (ss/ß/ẞ und fi/ﬁ fallen bewusst zusammen), nie eine Löschung:
 * gelöscht wird nur bei exakt gleichem NFC-Namen. Bis 0.1.x stand die Faltung als eigene Kopie hier; der Gegenleser
 * (2026-10-30) lehnte sie ab, sie liegt seit code-kit 0.44.0 im Kit. */

// Bewusst nicht `joinVaultPath`: Quellnamen sind keine Vault-Pfade; der Kit-Baustein machte aus `\` im Ordnernamen ein `/` und läse damit eine andere Datei.
const join = (dir: string, name: string): string => (dir === "" ? name : `${dir}/${name}`);

export interface MirrorScanOptions {
  /** Pfade relativ zur Wurzel (`/`-getrennt), deren Teilbaum der Scan nie betritt (z. B. der Vault, wenn er unter der
   *  Wurzel liegt, sonst läse der nächste Lauf die Spiegelkopien als Quelle). Vergleich NFC und gefaltet, nur ganze Segmente. */
  skipPaths?: string[];
}

/** Tiefensuche: Ordner werden gegen die Muster geprüft, bevor ihr Inhalt gelesen wird; unterhalb eines
 *  Treffers wird nicht erneut gematcht. `tick` läuft am Ende jeder Iteration (ohne `continue`). */
export async function scanMirrorSource(
  port: MirrorSourcePort,
  s: MirrorScanSettings,
  tick?: () => Promise<void>,
  options: MirrorScanOptions = {},
): Promise<MirrorScanResult> {
  const skipKeys = new Set((options.skipPaths ?? []).filter((p) => p !== "").map(foldCase));
  const parsed = parsePatterns(s.patterns.join("\n"));
  const rules: IgnoreRule[] = parsed.rules;
  const excluded = new Set(s.excludedNames.map(nfc));
  const extensions = new Set(s.extensions.map((e) => e.toLowerCase()));
  const result: MirrorScanResult = {
    state: "ok",
    files: [],
    skipped: { symlinks: 0, tooBig: 0, otherType: 0 },
    collisions: [],
    unreadable: [],
    incomplete: false,
    invalidPatterns: parsed.invalid,
  };

  const collected: { file: MirrorSourceFile; raw: string }[] = [];

  async function walk(dir: string, rawDir: string, inMatch: boolean, preloaded?: MirrorSourceEntry[]): Promise<void> {
    let entries: MirrorSourceEntry[];
    try {
      entries = preloaded ?? (await port.readdir(dir));
    } catch {
      result.unreadable.push(dir);
      return;
    }
    entries = [...entries].sort((a, b) => (nfc(a.name) < nfc(b.name) ? -1 : nfc(a.name) > nfc(b.name) ? 1 : 0));

    for (const entry of entries) {
      const name = nfc(entry.name);
      const path = join(dir, name);
      const rawPath = join(rawDir, entry.name);
      const skip = excluded.has(name) || (skipKeys.size > 0 && skipKeys.has(foldCase(path))) || (entry.kind === "dir" && name.startsWith(".") && !s.includeDotFolders);
      const isMatch = !inMatch && entry.kind !== "file" && matchIgnore(rules, path) !== null;
      // Ausgeschlossene Einträge bleiben in der Schleife, damit `tick` auch für sie läuft.
      if (skip) {
        // nichts zu tun
      } else if (entry.kind === "symlink") {
        if (inMatch || isMatch) result.skipped.symlinks++;
      } else if (entry.kind === "other") {
        if (inMatch) result.skipped.otherType++;
      } else if (entry.kind === "file") {
        if (inMatch) {
          if (!extensions.has(splitFileName(name).ext)) result.skipped.otherType++;
          else if (entry.size > s.maxFileBytes) result.skipped.tooBig++;
          else collected.push({ file: { path, size: entry.size, mtime: entry.mtime }, raw: rawPath });
        }
      } else {
        await walk(path, rawPath, inMatch || isMatch);
      }
      if (tick) await tick();
    }
  }

  let rootEntries: MirrorSourceEntry[];
  try {
    rootEntries = await port.readdir("");
  } catch {
    result.state = "unreachable";
    return result;
  }
  await walk("", "", false, rootEntries);
  result.incomplete = result.unreadable.length > 0;

  // Kollisionen über die ganzen Zielpfade der gesammelten Dateien (fängt Datei- und Ordnerebene).
  const groups = new Map<string, { file: MirrorSourceFile; raw: string }[]>();
  for (const c of collected) {
    const k = foldCase(c.file.path);
    const group = groups.get(k);
    if (group) group.push(c);
    else groups.set(k, [c]);
  }
  for (const members of groups.values()) {
    const [first] = members;
    if (members.length > 1) result.collisions.push(members.map((m) => m.raw));
    else if (first !== undefined) result.files.push(first.file);
  }
  if (result.files.length === 0) result.state = "empty";
  return result;
}
