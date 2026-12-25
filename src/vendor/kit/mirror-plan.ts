// vendored from code-kit@0.145.0, src/ts/pure/mirror-plan.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** One-way mirror, the plan: compares scan, manifest and target (`MirrorVaultPort`) and names per path what a run would do; writes nothing.
 *  Also the safeguards on a plan (`checkMirrorGuards`) and the fingerprint of the settings that decide what is mirrored. Pure.
 *  Origin: obsidian-kit `apps/docs-mirror/core/{plan,guards,fingerprint}.ts` (Welle 48); the grouping by folded name and the check for unreadable
 *  folders are linear now (the app copy was quadratic in both). */
import { foldCase as fold } from "./fold-case";
import type { MirrorManifestEntry, MirrorManifest } from "./mirror-manifest";
import type { MirrorPrivacyMode, MirrorSettings, MirrorScanResult, MirrorSourceFile } from "./mirror-scan";
import { ancestorsOf, splitFileName } from "./rel-path";
import { sha256Hex, sha256HexUtf8 } from "./sha256";

/** Der Vault, in den gespiegelt wird (Adapter der Vault-API). Pfade sind relativ zum Zielordner, `/`-getrennt.
 *  `list` liefert alle Dateien (keine Ordner) unterhalb des Zielordners, so wie das Dateisystem sie nennt
 *  (also unter Umständen NFD oder mit anderer Schreibweise). `stat` liefert `null`, wenn nichts am Pfad liegt. */
export interface MirrorVaultPort {
  list(): Promise<string[]>;
  stat(path: string): Promise<{ kind: "file" | "folder"; size: number; mtime: number } | null>;
  read(path: string): Promise<Uint8Array>;
  /** Start of the temporary names (`<prefix><n>`), a non-empty name part without `/`. The port alone knows it. */
  readonly tempPrefix: string;
  writeTemp(name: string, data: Uint8Array, mtime: number): Promise<void>;
  replace(tempName: string, path: string): Promise<void>;
  /** Removes a temporary file; a missing one is no error. Must reject every name that is not a temporary one. */
  removeTemp(name: string): Promise<void>;
  remove(path: string): Promise<void>;
  mkdirp(dir: string): Promise<void>;
  removeIfEmpty(dir: string): Promise<void>;
  clearTemp(): Promise<void>;
}

export type MirrorPlanClass = "new" | "changed" | "unchanged" | "delete" | "vault-modified" | "conflict" | "vault-only";

export interface MirrorPlanItem {
  /** NFC, relativ zum Zielordner. Bei `case-collision` aus dem Scan der Originalname der Quelle. */
  path: string;
  cls: MirrorPlanClass;
  src?: MirrorSourceFile;
  /** `delete`: der Eintrag, der entfällt. `unchanged`: der Eintrag, der ins MirrorManifest gehört (neu aufgenommen oder
   *  nachgezogen). Sonst der bisherige Eintrag, falls vorhanden. */
  entry?: MirrorManifestEntry;
  /** `new`: `vault-missing` = MirrorManifest ja, Quelle ja, Vault-Datei fehlt. `conflict`: `type-change` = am Zielpfad liegt
   *  ein Ordner, `case-collision` = anderer Name derselben Faltung (Groß-/Kleinschreibung, NFC). */
  reason?: "vault-missing" | "type-change" | "case-collision" | "unreadable" | "orphan-modified" | "recheck";
  /** Echter Name der vorgefundenen Vault-Datei (so, wie list/stat ihn liefern), gesetzt bei delete, changed,
   *  vault-modified, conflict und vault-only/orphan-modified. Task 8 ruft damit remove/replace auf, nicht mit `path`. */
  vaultPath?: string;
  /** The vault file at `vaultPath` as the plan saw it (`hash` only where the plan read it). `applyMirrorPlan` looks again
   *  before it overwrites or deletes, and leaves a file that no longer matches. A `conflict` or `vault-modified` file without
   *  a hash (plan without `seen`, unreadable while planning) is never overwritten. */
  seen?: MirrorSeenFile;
}

export interface MirrorSeenFile { size: number; mtime: number; hash?: string }

export interface MirrorPlan {
  items: MirrorPlanItem[];
  counts: Record<MirrorPlanClass, number>;
  /** Bytes, die der Lauf ohne Klick schreiben würde: Quellgröße von `new`, `changed` und `vault-modified`
   *  (Fortschritt/Anzeige). `conflict` zählt NICHT, er wird erst auf ausdrücklichen Klick geschrieben. */
  totalBytes: number;
  /** Größe des gespiegelten Vaults nach dem Lauf: Summe von `src.size` über ALLE Items mit Quelle (new, changed,
   *  unchanged, vault-modified, conflict), dazu die ungeprüft liegen bleibenden Einträge (`unchecked`, ihre letzte Quellgröße). Dagegen prüft `checkMirrorGuards` die Gesamtgröße. */
  mirrorBytes: number;
  skipped: MirrorScanResult["skipped"];
  sourceState: MirrorScanResult["state"];
  /** Manifest-Einträge unter einem nicht lesbaren Quellordner: weder gelöscht noch geprüft, bleiben im MirrorManifest. */
  unchecked: number;
  /** Pfade von Manifest-Einträgen, die still entfallen (Quelle weg und Vault-Datei weg, oder Datei im Vault
   *  verändert und deshalb behalten als vault-only/orphan-modified); kein `delete`. */
  forget: string[];
  /** Nur mit eingeschaltetem Pseudonymisieren. */
  privacy?: MirrorPlanPrivacy;
}

export interface MirrorPlanPrivacy {
  mode: Exclude<MirrorPrivacyMode, "off">;
  /** War der Pseudonymizer beim Planen bereit? */
  ready: boolean;
  /** „Verlangt“: Nicht-Markdown-Quelldateien, die nicht gespiegelt werden. */
  unverifiable: number;
  /** „Verlangt“: davon liegen so viele schon (aus früheren Läufen) ungeprüft im Vault und bleiben dort. */
  leftover: number;
  /** „Wenn verfügbar“: Nicht-Markdown-Dateien, die wie bisher ungeprüft geschrieben werden. */
  plainOther: number;
}


const seenFile = (st: { size: number; mtime: number }, hash?: string): MirrorSeenFile =>
  ({ size: st.size, mtime: st.mtime, ...(hash !== undefined ? { hash } : {}) });
const nfc = (s: string): string => s.normalize("NFC");
const emptyCounts = (): Record<MirrorPlanClass, number> => ({
  new: 0, changed: 0, unchanged: 0, delete: 0, "vault-modified": 0, conflict: 0, "vault-only": 0,
});
const hashOf = (b: Uint8Array): string => sha256Hex(b);

/** Bildet den MirrorPlan rein aus Scan, MirrorManifest und Vault. Liest Vault-Dateien nur, wenn Größe oder Zeit vom MirrorManifest
 *  abweichen (oder am Zielpfad eine fremde Datei liegt); Quelldateien nur bei gleicher Größe und anderer Zeit.
 *  Schreibt nichts. */
export async function buildMirrorPlan(input: {
  scan: MirrorScanResult;
  manifest: MirrorManifest;
  vault: MirrorVaultPort;
  readSource: (path: string) => Promise<Uint8Array>;
  /** Läuft am Anfang jeder Runde über Quelldatei und Manifest-Eintrag: der Aufrufer gibt dem Hauptthread Luft, meldet
   *  Fortschritt und bricht ab, indem er wirft. Ohne sie friert ein MirrorPlan mit vielen vorhandenen Dateien ohne MirrorManifest
   *  (Lesen und Hashen) die Oberfläche ein (Befund 2026-10-31). */
  step?: () => Promise<void>;
  /** Stellung des Schalters „Pseudonymisieren“ und ob der Pseudonymizer jetzt bereit ist; fehlt = Aus. */
  privacy?: { mode: MirrorPrivacyMode; ready: boolean };
}): Promise<MirrorPlan> {
  const { scan, manifest, vault, readSource, step } = input;
  const mode = input.privacy?.mode ?? "off";
  const ready = input.privacy?.ready ?? false;
  const privacy: MirrorPlanPrivacy | undefined = mode === "off" ? undefined : { mode, ready, unverifiable: 0, leftover: 0, plainOther: 0 };
  /** Muss eine schon gespiegelte Markdown-Datei noch einmal durch den Pseudonymizer? „Wenn verfügbar“ nur, wenn er bereit ist (sonst schriebe jeder Lauf alles neu). */
  const needsCheck = (path: string, entry: MirrorManifestEntry | undefined): boolean => {
    if (mode === "off" || splitFileName(path).ext !== "md") return false;
    if (mode === "required") return entry?.checked !== "full";
    return ready && entry?.checked === undefined;
  };
  const items: MirrorPlanItem[] = [];
  const forget: string[] = [];
  let unchecked = 0;
  let uncheckedBytes = 0;

  /** Hash der Quelldatei; `null`, wenn sie sich nicht lesen lässt (EACCES, verschwunden): die Datei wird ein Konflikt
   *  `unreadable`, der MirrorPlan bricht nicht ab. */
  const sourceHash = async (path: string): Promise<string | null> => {
    try { return hashOf(await readSource(path)); } catch { return null; }
  };

  const byFold = new Map<string, string[]>();
  for (const real of await vault.list()) {
    const k = fold(real);
    const list = byFold.get(k);
    if (list) list.push(real);
    else byFold.set(k, [real]);
  }
  const handled = new Set<string>();
  const lookup = (path: string): { exact?: string; other: string[] } => {
    const cands = byFold.get(fold(path)) ?? [];
    const exact = cands.find((c) => nfc(c) === path);
    return { exact, other: cands.filter((c) => c !== exact) };
  };

  // Kollisionen: Mitglieder sind Konflikte, zugehörige Manifest-Einträge bleiben unberührt.
  const collisionKeys = new Set<string>();
  for (const group of scan.collisions) {
    for (const member of group) {
      collisionKeys.add(fold(member));
      items.push({ path: member, cls: "conflict", reason: "case-collision" });
    }
  }
  for (const k of collisionKeys) for (const real of byFold.get(k) ?? []) handled.add(real);

  const sourceKeys = new Set(scan.files.map((f) => fold(f.path)));
  const unreadableKeys = new Set(scan.unreadable.map(fold));
  /** The path itself or a folder above it could not be read. */
  const notChecked = (path: string): boolean => {
    const k = fold(path);
    return unreadableKeys.size > 0 && (unreadableKeys.has(k) || ancestorsOf(k).some((a) => unreadableKeys.has(a)));
  };

  for (const src of scan.files) {
    await step?.();
    const path = src.path;
    const old = Object.hasOwn(manifest, path) ? manifest[path] : undefined;
    const { exact, other } = lookup(path);
    for (const o of other) handled.add(o);

    // „Verlangt“: was der Pseudonymizer nicht lesen kann, wird nicht gespiegelt. Eine vorhandene Datei bleibt liegen (kein Löschen, kein „nur im Vault“).
    // Der Pseudonymizer erfasst nur Markdown.
    if (privacy && mode === "required" && splitFileName(path).ext !== "md") {
      privacy.unverifiable++;
      if (exact !== undefined) { handled.add(exact); if (old) privacy.leftover++; }
      continue;
    }

    if (exact === undefined && other.length > 0) {
      items.push({ path, cls: "conflict", src, entry: old, reason: "case-collision", vaultPath: other[0] });
      continue;
    }
    const st = await vault.stat(exact ?? path);
    if (st !== null && st.kind === "folder") {
      items.push({ path, cls: "conflict", src, entry: old, reason: "type-change" });
      continue;
    }
    if (st === null) {
      items.push(old ? { path, cls: "new", src, entry: old, reason: "vault-missing" } : { path, cls: "new", src });
      continue;
    }
    // list kann eine Datei verschweigen, die stat findet: sie zählt wie ein Treffer in list.
    const real = exact ?? path;
    handled.add(real);

    if (!old) {
      // Fremde Datei am Zielpfad: gleiche Größe wie die Quelle ist Voraussetzung für gleichen Inhalt.
      if (st.size !== src.size) {
        // Hashed because a released conflict is overwritten: size and time alone would miss a same-size edit that keeps the time.
        // A file that cannot be read stays without hash, and `applyMirrorPlan` then leaves it alone.
        let found: string | undefined;
        try { found = hashOf(await vault.read(real)); } catch { found = undefined; }
        items.push({ path, cls: "conflict", src, vaultPath: real, seen: seenFile(st, found) });
        continue;
      }
      const vh = hashOf(await vault.read(real));
      const sh = await sourceHash(path);
      if (sh === null) {
        items.push({ path, cls: "conflict", src, vaultPath: real, reason: "unreadable", seen: seenFile(st, vh) });
        continue;
      }
      if (vh === sh && needsCheck(path, undefined)) {
        // Inhaltsgleich mit der Quelle heißt Klartext: nicht übernehmen, sondern durch den Pseudonymizer schreiben (verloren geht nichts).
        items.push({ path, cls: "changed", src, vaultPath: real, reason: "recheck", seen: seenFile(st, vh) });
      } else if (vh === sh) {
        const adopted: MirrorManifestEntry = { path, srcSize: src.size, srcMtime: src.mtime, size: st.size, mtime: st.mtime, hash: vh };
        items.push({ path, cls: "unchanged", src, entry: adopted });
      } else items.push({ path, cls: "conflict", src, vaultPath: real, seen: seenFile(st, vh) });
      continue;
    }

    let current = old;
    if (st.size !== old.size || st.mtime !== old.mtime) {
      const vh = hashOf(await vault.read(real));
      if (vh !== (old.vaultHash ?? old.hash)) {
        items.push({ path, cls: "vault-modified", src, entry: old, vaultPath: real, seen: seenFile(st, vh) });
        continue;
      }
      current = { ...old, size: st.size, mtime: st.mtime };
    }
    const seen = seenFile(st);
    if (src.size !== old.srcSize) {
      items.push({ path, cls: "changed", src, entry: old, vaultPath: real, seen });
    } else if (src.mtime === old.srcMtime) {
      if (needsCheck(path, old)) items.push({ path, cls: "changed", src, entry: old, vaultPath: real, reason: "recheck", seen });
      else items.push({ path, cls: "unchanged", src, entry: current });
    } else {
      const sh = await sourceHash(path);
      if (sh === null) items.push({ path, cls: "conflict", src, entry: old, vaultPath: real, reason: "unreadable", seen });
      else if (sh !== old.hash) items.push({ path, cls: "changed", src, entry: old, vaultPath: real, seen });
      else if (needsCheck(path, old)) items.push({ path, cls: "changed", src, entry: old, vaultPath: real, reason: "recheck", seen });
      else items.push({ path, cls: "unchanged", src, entry: { ...current, srcSize: src.size, srcMtime: src.mtime } });
    }
  }

  // Manifest-Einträge ohne Quelle: nur bei erreichbarer, nicht leerer Quelle kann etwas entfallen. Ein Eintrag, dessen
  // Faltung zu einer Quelldatei oder einem Kollisionsmitglied gehört (Case-Umbenennung), bleibt unberührt.
  for (const e of Object.values(manifest)) {
    await step?.();
    const { exact } = lookup(e.path);
    if (exact !== undefined) handled.add(exact);
    const k = fold(e.path);
    if (sourceKeys.has(k) || collisionKeys.has(k)) continue;
    if (scan.state !== "ok") continue;
    if (notChecked(e.path)) {
      unchecked++;
      if (exact !== undefined) uncheckedBytes += e.srcSize; // liegt die Datei noch im Vault, zählt sie zu seiner Größe
      continue;
    }
    const st = exact !== undefined ? await vault.stat(exact) : null;
    if (exact === undefined || st === null || st.kind !== "file") {
      forget.push(e.path);
      continue;
    }
    // Wie bei vault-modified: erst stat, nur bei Abweichung lesen und hashen.
    if (st.size !== e.size || st.mtime !== e.mtime) {
      if (hashOf(await vault.read(exact)) !== (e.vaultHash ?? e.hash)) {
        items.push({ path: e.path, cls: "vault-only", entry: e, reason: "orphan-modified", vaultPath: exact });
        forget.push(e.path);
        continue;
      }
    }
    items.push({ path: e.path, cls: "delete", entry: e, vaultPath: exact, seen: seenFile(st) });
  }

  for (const reals of byFold.values()) {
    for (const real of reals) if (!handled.has(real)) items.push({ path: nfc(real), cls: "vault-only" });
  }

  items.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  forget.sort();
  const counts = emptyCounts();
  let totalBytes = 0;
  let mirrorBytes = uncheckedBytes;
  for (const it of items) {
    counts[it.cls]++;
    if (privacy && mode === "if-available" && it.src && splitFileName(it.path).ext !== "md" && (it.cls === "new" || it.cls === "changed" || it.cls === "vault-modified")) privacy.plainOther++;
    if (it.src) mirrorBytes += it.src.size;
    if (it.src && (it.cls === "new" || it.cls === "changed" || it.cls === "vault-modified")) totalBytes += it.src.size;
  }
  return { items, counts, totalBytes, mirrorBytes, skipped: scan.skipped, sourceState: scan.state, unchecked, forget, ...(privacy ? { privacy } : {}) };
}

/** Reihenfolge ist Teil des Vertrags: die Vorschau zeigt die Gründe in dieser Folge. */
export type MirrorConfirmReason = "first-run" | "threshold" | "settings-changed" | "total-size" | "conflicts";

export interface MirrorGuardResult {
  /** Gesetzt: der Lauf schreibt und löscht nichts (Löschschutz); `confirm` ist dann leer. */
  blocked: "source-unreachable" | "source-empty" | null;
  confirm: MirrorConfirmReason[];
}

/** Prüft den MirrorPlan gegen die Sicherungen. `manifestSize` ist die Zahl der Manifest-Einträge vor dem Lauf. Eine
 *  unvollständige Quelle (`plan.unchecked`) braucht keinen eigenen Grund: die Vorschau nennt die Zahl, und der MirrorPlan
 *  leitet unter einem nicht lesbaren Ordner ohnehin keine Löschung ab. */
export function checkMirrorGuards(
  plan: MirrorPlan,
  ctx: { hadManifest: boolean; manifestSize: number; fingerprintChanged: boolean },
  s: Pick<MirrorSettings, "deleteThresholdFiles" | "deleteThresholdPercent" | "maxTotalBytes">,
): MirrorGuardResult {
  if (plan.sourceState === "unreachable") return { blocked: "source-unreachable", confirm: [] };
  if (plan.sourceState === "empty") return { blocked: "source-empty", confirm: [] };

  const confirm: MirrorConfirmReason[] = [];
  if (!ctx.hadManifest) confirm.push("first-run");

  // Beide Bedingungen, jeweils "mindestens"; ganzzahlig gerechnet, damit 20 von 100 genau auf der Grenze trifft.
  const deletes = plan.counts.delete;
  if (
    deletes > 0 && ctx.manifestSize > 0 &&
    deletes >= s.deleteThresholdFiles &&
    deletes * 100 >= s.deleteThresholdPercent * ctx.manifestSize
  ) confirm.push("threshold");

  if (ctx.fingerprintChanged) confirm.push("settings-changed");
  if (plan.mirrorBytes > s.maxTotalBytes) confirm.push("total-size");
  if (plan.counts.conflict > 0) confirm.push("conflicts");
  return { blocked: null, confirm };
}

/** Fingerabdruck der Einstellungen, die den Umfang der Spiegelung bestimmen (Spec § 3).
 *  Schwelle, Gesamtgröße und Start-Schalter fehlen mit Absicht: sie ändern nicht, was gespiegelt wird.
 *  `root` ist das Ergebnis von `validateMirrorRoot` (getrimmt, ohne Schrägstrich am Ende).
 *  Kanonisch: feste Schlüsselreihenfolge, Listen sortiert, JSON als Trenner-sichere Serialisierung. */
export function mirrorFingerprint(s: MirrorSettings, root: string): string {
  const canonical = JSON.stringify([
    ["root", root],
    ["patterns", s.patterns.slice().sort()],
    ["excludedNames", s.excludedNames.slice().sort()],
    ["extensions", s.extensions.slice().sort()],
    ["maxFileBytes", s.maxFileBytes],
    ["includeDotFolders", s.includeDotFolders],
    // Nur wenn an: sonst fragte jedes bestehende Gerät nach dem Update einmal grundlos nach.
    ...(s.pseudonymize === "off" ? [] : [["pseudonymize", s.pseudonymize]]),
  ]);
  return sha256HexUtf8(canonical);
}
