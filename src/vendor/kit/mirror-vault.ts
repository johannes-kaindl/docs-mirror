// vendored from code-kit@0.131.1, src/ts/pure/mirror-vault.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** One-way mirror, the target over a host file adapter. Every path is checked before it reaches the adapter (`rel-path`), nothing under the
 *  configuration folder is listed, written or removed, and temporary files have their own place. The adapter is injected: no host import.
 *  Origin: obsidian-kit `apps/docs-mirror/obsidian/vault-io.ts` (Welle 48); configuration folder, temporary folder and prefix are options now. */
import { ensureDir, type DirStore } from "./ensure-dir";
import { foldCase } from "./fold-case";
import type { MirrorVaultPort } from "./mirror-plan";
import { baseName, checkRelPath } from "./rel-path";

/** What the port needs from Obsidian's `DataAdapter` (which satisfies it as it is). Paths are relative to the vault root; "" is the root. */
export interface MirrorAdapter extends DirStore {
  list(path: string): Promise<{ files: string[]; folders: string[] }>;
  stat(path: string): Promise<{ type: "file" | "folder"; size?: number; mtime?: number } | null>;
  readBinary(path: string): Promise<ArrayBuffer>;
  writeBinary(path: string, data: ArrayBuffer, options?: { mtime?: number }): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  rmdir(path: string, recursive: boolean): Promise<void>;
}

export interface AdapterMirrorVaultOptions {
  /** The host's configuration folder (Obsidian: `vault.configDir`). Nothing below it is listed or written, except `tempDir`. */
  configDir: string;
  /** Folder of the temporary files, a real sub path of `configDir`, so they are neither indexed nor synced. */
  tempDir: string;
  /** Start of the temporary names, see `MirrorVaultPort.tempPrefix`. */
  tempPrefix: string;
}

/** `MirrorVaultPort` over a file adapter rooted at the target. Measured on Obsidian's adapter: `rename` throws if the target exists or its folder is
 *  missing, `remove` throws on a missing file and on a folder, `rmdir(path, false)` throws on an empty folder too. So `replace` is only `rename`
 *  (the caller removed the old target), `remove` is idempotent, and `removeIfEmpty` checks with `list` before `rmdir(path, true)`. */
function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

/** `MirrorVaultPort` über `app.vault.adapter` (nie TFile/Vault-Index). `tempDir` liegt unter `configDir`, damit die
 *  Temp-Dateien nicht im Vault-Index und nicht im Sync-Umfang stehen.
 *
 *  Gemessen (docs/ADAPTER-MESSUNG.md): `rename` wirft bei bestehendem Ziel und bei fehlendem Elternordner,
 *  `remove` wirft bei fehlender Datei und auf einem Ordner, `rmdir(path, false)` wirft auch auf einem leeren
 *  Ordner. Deshalb: `replace` = nur `rename` (wirft bei vorhandenem Ziel; der Aufrufer entfernt das alte Ziel), `remove` ist idempotent,
 *  `removeIfEmpty` prüft per `list` und räumt dann mit `rmdir(path, true)`. */
export function createAdapterMirrorVault(adapter: MirrorAdapter, options: AdapterMirrorVaultOptions): MirrorVaultPort {
  const { configDir, tempDir, tempPrefix } = options;
  if (tempPrefix === "" || tempPrefix.includes("/")) throw new Error("mirror: the temporary prefix must be a non-empty name part");
  /** Names without `/` that start with the prefix live in the temporary folder. */
  const isTempName = (p: string): boolean => p.startsWith(tempPrefix) && !p.includes("/");

  // Das Temp-Verzeichnis ist das einzige, das `clearTemp` anfasst: es muss ein echter Unterpfad von configDir sein.
  const tc = checkRelPath(tempDir);
  if (!tc.ok || !tempDir.startsWith(`${configDir}/`)) {
    throw new Error(`mirror: temp directory "${tempDir}" must be a relative path below ${configDir}/`);
  }

  /** Schranke für jeden Vault-Pfad vor einem Adapteraufruf: `..`, absolut, `\`, NUL, leer und `.`-Segmente wirft. */
  const safe = (p: string): string => {
    const r = checkRelPath(p);
    if (!r.ok) throw new Error(`mirror: unsafe vault path "${p}" (${r.problem})`);
    return p;
  };
  // Gefaltet: auf einem case-insensitiven Dateisystem erreicht `.OBSIDIAN/x` dasselbe Verzeichnis.
  const configKey = foldCase(configDir);
  const underConfig = (p: string): boolean => { const k = foldCase(p); return k === configKey || k.startsWith(`${configKey}/`); };
  /** Zielpfad im Vault: wie `safe`, kein Wurzelname im Temp-Schema (der würde als Temp-Datei gelesen) und nie unter
   *  `configDir` (dort liegen Einstellungen und Plugins, die der Spiegel nicht anfasst). */
  const target = (p: string): string => {
    safe(p);
    if (isTempName(p)) throw new Error(`mirror: "${p}" is reserved for temporary files`);
    if (underConfig(p)) throw new Error(`mirror: refusing to write "${p}" (inside ${configDir})`);
    return p;
  };
  /** Temp-Namen laufen über ihre eigene Prüfung (Präfix, kein `/`), alles andere über `safe`. */
  const real = (p: string): string => (isTempName(p) ? `${tempDir}/${p}` : safe(p));
  const tempOnly = (name: string): string => {
    if (!isTempName(name)) throw new Error(`mirror: "${name}" is not a temporary file name`);
    return `${tempDir}/${name}`;
  };

  async function walk(dir: string, out: string[]): Promise<void> {
    const l = await adapter.list(dir);
    out.push(...l.files.filter((f) => !underConfig(f)));
    for (const sub of l.folders) {
      if (underConfig(sub)) continue;
      await walk(sub, out);
    }
  }

  const removeExisting = async (p: string): Promise<void> => {
    if (await adapter.exists(p)) await adapter.remove(p);
  };

  return {
    tempPrefix,
    async list() {
      const out: string[] = [];
      await walk("", out);
      return out.sort();
    },
    async stat(path) {
      const s = await adapter.stat(real(path));
      if (!s) return null;
      return { kind: s.type === "folder" ? "folder" : "file", size: s.size ?? 0, mtime: s.mtime ?? 0 };
    },
    async read(path) {
      return new Uint8Array(await adapter.readBinary(real(path)));
    },
    async writeTemp(name, data, mtime) {
      const path = tempOnly(name);
      await ensureDir(adapter, tempDir);
      await adapter.writeBinary(path, toArrayBuffer(data), { mtime });
    },
    async replace(tempName, path) {
      const to = target(path);
      const from = tempOnly(tempName);
      // Löscht nie selbst: `rename` wirft bei vorhandenem Ziel, und das ist gewollt (B1). Ein Ziel, das erst nach dem
      // Planen entstanden ist (fremde Datei), bleibt so unberührt; das Entfernen des alten Ziels besorgt `applyMirrorPlan`.
      await adapter.rename(from, to);
    },
    async remove(path) {
      await removeExisting(target(path));
    },
    async removeTemp(name) {
      await removeExisting(tempOnly(name));
    },
    async mkdirp(dir) {
      await ensureDir(adapter, target(dir));
    },
    async removeIfEmpty(dir) {
      target(dir);
      if (underConfig(dir)) throw new Error(`mirror: refusing to remove "${dir}" (inside ${configDir})`);
      const s = await adapter.stat(dir);
      if (s?.type !== "folder") return;
      const isEmpty = async (): Promise<boolean> => {
        const l = await adapter.list(dir);
        return l.files.length === 0 && l.folders.length === 0;
      };
      if (!(await isEmpty())) return;
      // Zweite Prüfung unmittelbar vor dem rekursiven rmdir: hält das Fenster für eine neu angelegte Datei klein.
      if (!(await isEmpty())) return;
      await adapter.rmdir(dir, true);
    },
    async clearTemp() {
      if (!(await adapter.exists(tempDir))) return;
      const l = await adapter.list(tempDir);
      for (const f of l.files) {
        const base = baseName(f);
        if (base.startsWith(tempPrefix)) await adapter.remove(f);
      }
    },
  };
}
