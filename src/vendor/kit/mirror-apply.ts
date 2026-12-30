// vendored from code-kit@0.152.0, src/ts/pure/mirror-apply.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** One-way mirror, apply a plan: all deletions first, then all writes; per file a temporary file, checked against the bytes read, then swapped in.
 *  The failure mode is "file missing", never "file half". Deletes only what the manifest holds. An optional privacy transform (`MirrorProtector`)
 *  can change or hold back markdown files. Pure: every effect goes through `MirrorApplyIo`. Origin: obsidian-kit
 *  `apps/docs-mirror/core/apply.ts`, `protect.ts` and the counters of `run-info.ts` (Welle 48); the temporary prefix comes from the target port. */
import { bytesEqual } from "./bytes-equal";
import { createCooperativeYield, type NowPort } from "./cooperative-yield";
import { errorMessage } from "./error-message";
import type { MirrorCheckLevel, MirrorManifest, MirrorManifestEntry } from "./mirror-manifest";
import type { MirrorPlan, MirrorPlanItem, MirrorVaultPort } from "./mirror-plan";
import type { MirrorPrivacyMode } from "./mirror-scan";
import { quietNewMarks } from "./quiet-text";
import { ancestorsOf, splitFileName } from "./rel-path";
import { sha256Hex } from "./sha256";

export interface MirrorRunCounts {
  created: number;
  updated: number;
  unchanged: number;
  deleted: number;
  overwritten: number;
  skipped: number;
  errors: number;
  /** Nur mit Pseudonymisieren, nur wenn über 0: nicht geschrieben, wartet auf den Pseudonymizer. */
  waiting?: number;
  /** Nicht geschrieben, weil nicht vollständig prüfbar. */
  unverifiable?: number;
  /** Nicht geschrieben, weil der Pseudonymizer fehlte, gesperrt oder nicht bereit war. */
  unavailable?: number;
  /** „Verlangt“: Nicht-Markdown-Quelldateien, die nicht gespiegelt werden. */
  attachments?: number;
  /** „Verlangt“: ungeprüfte Fassungen aus früheren Läufen, die im Vault liegen bleiben. */
  stale?: number;
  /** In „Wenn verfügbar“ ungeprüft geschrieben. */
  plain?: number;
  /** Nur mit `MirrorApplyOptions.commands`: nicht geschrieben, wartet auf die Freigabe neuer Befehle. */
  commands?: number;
}

/** Warum eine Datei nicht geschrieben wurde. `waiting`: der Pseudonymizer will erst prüfen lassen. `unverifiable`: nicht vollständig prüfbar. `unavailable`: er fehlt, ist gesperrt oder nicht bereit. `commands`: der Text bringt eine Befehlsform neu mit, die niemand freigegeben hat. */
export type MirrorHoldReason = "waiting" | "unverifiable" | "unavailable" | "commands";


export type MirrorProtected<Stop extends string = string, Place = unknown> =
  /** `checked: null` = Klartext (nur in „Wenn verfügbar“). */
  | { kind: "write"; bytes: Uint8Array; checked: MirrorCheckLevel | null }
  | { kind: "hold"; why: MirrorHoldReason; places?: Place[] }
  | { kind: "error" }
  /** Gilt für jede weitere Datei des Laufs. */
  | { kind: "stop"; why: Stop | "aborted" | "not-ready" };

/** The privacy transform of markdown files (for example a pseudonymizer). The host implements it; `Stop` and `Place` are its own reason and finding types. */
export interface MirrorProtector<Stop extends string = string, Place = unknown> {
  /** Ist der Pseudonymizer jetzt bereit? Entscheidet, ob „Wenn verfügbar“ bisher ungeprüfte Dateien neu anfasst. Wirft nie. */
  ready(): boolean;
  /** Eine Markdown-Datei: `path` ist relativ zum Zielordner, `bytes` die Quelle. Nur in „Wenn verfügbar“ und „Verlangt“ gerufen. Wirft nie. */
  protect(mode: Exclude<MirrorPrivacyMode, "off">, path: string, bytes: Uint8Array, signal: AbortSignal): Promise<MirrorProtected<Stop, Place>>;
}

export interface MirrorApplyIo<Stop extends string = string, Place = unknown> {
  vault: MirrorVaultPort;
  /** Liest eine Quelldatei (Pfad wie in `MirrorPlanItem.path`); wirft, wenn sie fehlt. */
  readSource: (path: string) => Promise<Uint8Array>;
  yieldToUi: () => Promise<void>;
  signal: AbortSignal;
  onProgress(done: number, total: number): void;
  saveManifest(m: MirrorManifest): Promise<void>;
  /** Pflicht, sobald `plan.privacy` gesetzt ist: fehlt er dann, wird keine Markdown-Datei geschrieben. */
  protector?: MirrorProtector<Stop, Place>;
}

export interface MirrorHeldFile<Stop extends string = string, Place = unknown> {
  path: string;
  why: MirrorHoldReason;
  /** Art der Stellen, die die Kontrolle des Ergebnisses beanstandet hat. */
  places?: Place[];
  /** Bei `unavailable`: woran es lag. */
  stop?: Stop | "aborted" | "not-ready";
  /** „Verlangt“: im Vault liegt aus einem früheren Lauf noch eine ungeprüfte Fassung dieser Datei, und sie bleibt. */
  stale?: true;
  /** Bei `commands`: SHA-256 der Quelldatei, für die die Freigabe gilt. */
  hash?: string;
}

export interface MirrorApplyOptions {
  /** Konflikte mit Inhaltsabweichung, die überschrieben werden dürfen (Pfad im MirrorPlan) oder alle. */
  overwrite: ReadonlySet<string> | "all";
  /** Das MirrorManifest wird nach jeweils so vielen erledigten Einträgen zwischengespeichert. */
  saveEvery: number;
  /** Schrittweite des kooperativen Zeittors (Standard 250 ms); `0` = jede Runde. */
  yieldEveryMs?: number;
  clock?: NowPort;
  /** Befehlsformen (`<% … %>`, wie `pure/quiet-text` sie erkennt): Eine Markdown-Datei, deren zu schreibender Text eine neu gegenüber der Vault-Datei mitbringt, wird nur mit
   *  Freigabe geschrieben, sonst zurückgehalten (`commands`). Die Freigabe gilt für `path` mit genau dieser Quelle. Ohne die Option wird nichts zurückgehalten. */
  commands?: { approved(path: string, sourceHash: string): boolean };
}

export interface MirrorApplyResult<Stop extends string = string, Place = unknown> {
  manifest: MirrorManifest;
  counts: MirrorRunCounts;
  aborted: boolean;
  errors: { path: string; message: string }[];
  /** Zurückgehaltene Dateien, vom Pseudonymizer oder wegen neuer Befehle (nicht geschrieben; der nächste Lauf versucht sie neu). */
  held: MirrorHeldFile<Stop, Place>[];
  /** Gesetzt, wenn der Pseudonymizer für alle weiteren Dateien ausfiel. */
  stopped?: Stop | "aborted" | "not-ready";
}

/** Führt einen MirrorPlan aus. Zuerst alle Löschungen, dann alle Schreibungen (eine Case-Umbenennung darf eine frisch
 *  geschriebene Datei nicht löschen). Jede Datei: Eltern anlegen, Temp-Datei schreiben, Temp gegen die gelesenen Bytes
 *  prüfen, bei bestehendem Ziel `remove`, dann `replace`. Ausfallmodus ist „Datei fehlt“, nie „Datei halb“.
 *  Vor `remove` wird das Ziel erneut angesehen (`MirrorPlanItem.seen`, Hash): was sich seit dem MirrorPlan geändert hat, bleibt
 *  und zählt als Fehler. Das hält einen Lauf: der nächste MirrorPlan sieht die Datei als `vault-modified` und überschreibt sie
 *  (Einweg-Spiegel).
 *  Löscht nur, was im MirrorManifest steht; `vault-only` und nicht überschreibbare Konflikte (Groß-/Kleinschreibung,
 *  Typwechsel) fasst es nie an. Am Ende (auch nach Abbruch) wird das Teil-Manifest gespeichert. */
export async function applyMirrorPlan<Stop extends string = string, Place = unknown>(
  plan: MirrorPlan, manifest: MirrorManifest, io: MirrorApplyIo<Stop, Place>, opts: MirrorApplyOptions,
): Promise<MirrorApplyResult<Stop, Place>> {
  const next: MirrorManifest = { ...manifest };
  const counts: MirrorRunCounts = {
    created: 0, updated: 0, unchanged: 0, deleted: 0, overwritten: 0,
    skipped: plan.skipped.symlinks + plan.skipped.tooBig + plan.skipped.otherType, errors: 0,
  };
  const errors: { path: string; message: string }[] = [];
  const privacy = plan.privacy;
  const held: MirrorHeldFile<Stop, Place>[] = [];
  let stopped: Stop | "aborted" | "not-ready" | undefined;
  let userAbort = false;
  const hold = (it: MirrorPlanItem, why: MirrorHoldReason, detail: Pick<MirrorHeldFile<Stop, Place>, "places" | "stop" | "hash"> = {}): void => {
    const stale = privacy?.mode === "required" && it.vaultPath !== undefined && it.entry?.checked !== "full" && (it.cls === "changed" || it.cls === "vault-modified");
    held.push({ path: it.path, why, ...detail, ...(stale ? { stale } : {}) });
    counts[why] = (counts[why] ?? 0) + 1;
    if (stale) counts.stale = (counts.stale ?? 0) + 1;
  };
  // Anhänge haben keinen Pfad im MirrorPlan: sie zählen für sich, „nicht prüfbar“ zählt nur, was darunter auch aufgelistet ist.
  if (privacy && privacy.unverifiable > 0) counts.attachments = privacy.unverifiable;
  if (privacy && privacy.leftover > 0) counts.stale = privacy.leftover;
  const fail = (path: string, e: unknown): void => {
    errors.push({ path, message: errorMessage(e) });
    counts.errors++;
  };

  try {
    await io.vault.clearTemp();
  } catch (e) {
    fail("", e);
  }

  for (const p of plan.forget) delete next[p];
  for (const it of plan.items) {
    if (it.cls === "unchanged" && it.entry) {
      next[it.path] = it.entry;
      counts.unchanged++;
    } else if (it.cls === "unchanged") counts.unchanged++;
  }

  const mayOverwrite = (it: MirrorPlanItem): boolean =>
    it.cls === "conflict" && it.src !== undefined && it.reason === undefined &&
    (opts.overwrite === "all" || opts.overwrite.has(it.path));
  const deletes = plan.items.filter((it) => it.cls === "delete");
  const writes = plan.items.filter((it) => {
    if (!it.src) return false;
    return it.cls === "new" || it.cls === "changed" || it.cls === "vault-modified" || it.cls === "conflict";
  });
  const work = [...deletes, ...writes];
  const total = work.length;

  let tempSeq = 0;
  const removeTemp = async (name: string): Promise<void> => {
    try { await io.vault.removeTemp(name); } catch { /* best effort; clearTemp des nächsten Laufs räumt auf */ }
  };

  /** Looks at the target again right before it goes: between plan and apply lies the run itself (the preview is covered by the runner, which compares `seen`). `"absent"` when
   *  nothing is there, `"same"` when the file is still what the plan saw (size and time, then the bytes against the hash the plan
   *  or the manifest holds), else `"changed"`. `"unreadable"` when it cannot be read now, or the plan has no hash to compare a
   *  `conflict` or `vault-modified` file with (it could not read it). */
  async function lookAgain(it: MirrorPlanItem, target: string): Promise<"absent" | "same" | "changed" | "unreadable"> {
    try {
      const st = await io.vault.stat(target);
      if (st === null) return "absent";
      if (st.kind !== "file" || it.vaultPath === undefined) return "changed";
      if (it.seen && (st.size !== it.seen.size || st.mtime !== it.seen.mtime)) return "changed";
      // Only `changed` and `delete` expect the manifest's content there; a `vault-modified` or `conflict` file is meant to differ,
      // so only the hash of the plan can tell whether it is still the same. Without one the file is left alone.
      const fromManifest = it.cls === "changed" || it.cls === "delete" ? it.entry?.vaultHash ?? it.entry?.hash : undefined;
      const expected = it.seen?.hash ?? fromManifest;
      if (expected === undefined && (it.cls === "conflict" || it.cls === "vault-modified")) return "unreadable";
      if (expected !== undefined && sha256Hex(await io.vault.read(target)) !== expected) return "changed";
      return "same";
    } catch {
      return "unreadable";
    }
  }
  // The plan believed size and time, the content says otherwise: with mtime 0 the next plan hashes instead of failing for ever.
  const distrust = (it: MirrorPlanItem): void => {
    const e = Object.hasOwn(next, it.path) ? next[it.path] : undefined;
    if (e && it.seen && e.size === it.seen.size && e.mtime === it.seen.mtime) next[it.path] = { ...e, mtime: 0 };
  };
  const CHANGED = "the target changed after the plan was made and was left as it is";
  const UNREADABLE = "the target could not be read and was left as it is";

  async function deleteOne(it: MirrorPlanItem): Promise<void> {
    // Nur Dateien aus dem MirrorManifest dürfen gehen.
    if (!Object.hasOwn(next, it.path)) { counts.skipped++; return; }
    const target = it.vaultPath ?? it.path;
    const seen = await lookAgain(it, target);
    if (seen === "changed" || seen === "unreadable") { distrust(it); fail(it.path, new Error(seen === "changed" ? CHANGED : UNREADABLE)); return; }
    try {
      await io.vault.remove(target);
    } catch (e) {
      fail(it.path, e);
      return;
    }
    delete next[it.path];
    counts.deleted++;
    // Leere Ordner von innen nach außen; removeIfEmpty lässt Ordner mit Inhalt stehen.
    try {
      for (const dir of ancestorsOf(target).reverse()) await io.vault.removeIfEmpty(dir);
    } catch (e) {
      fail(it.path, e);
    }
  }

  /** Would `bytes` bring a command into the note that the vault file of `it` does not hold? A file that cannot be read holds none. */
  async function bringsCommands(it: MirrorPlanItem, bytes: Uint8Array): Promise<boolean> {
    const decoder = new TextDecoder();
    const text = decoder.decode(bytes);
    if (quietNewMarks(text, "") === text) return false;
    if (it.vaultPath === undefined) return true;
    let before: string;
    try { before = decoder.decode(await io.vault.read(it.vaultPath)); } catch { return true; }
    return quietNewMarks(text, before) !== text;
  }

  async function writeOne(it: MirrorPlanItem): Promise<void> {
    const src = it.src;
    if (!src) return;
    if (it.cls === "conflict" && !mayOverwrite(it)) { counts.skipped++; return; }
    const markdown = splitFileName(it.path).ext === "md";
    // „Verlangt“ schreibt nichts, was der Pseudonymizer nicht liest (der MirrorPlan lässt solche Dateien schon aus; zweite Schranke).
    if (privacy?.mode === "required" && !markdown) { hold(it, "unverifiable"); return; }
    if (privacy && markdown && stopped !== undefined) { hold(it, "unavailable", { stop: stopped }); return; }
    let bytes: Uint8Array;
    try {
      bytes = await io.readSource(it.path);
    } catch (e) {
      fail(it.path, e);
      return;
    }
    if (bytes.byteLength !== src.size) {
      fail(it.path, new Error(`source changed during the run: ${bytes.byteLength} bytes read, ${src.size} scanned`));
      return;
    }
    const hash = sha256Hex(bytes);
    // Vor jedem Anlegen (auch von Ordnern, ihr Name kann ein Name sein): was wird geschrieben, und ob überhaupt.
    let out = bytes;
    let checked: MirrorCheckLevel | null = null;
    if (privacy && markdown) {
      let p: MirrorProtected<Stop, Place>;
      if (!io.protector) p = { kind: "stop", why: "not-ready" };
      else {
        try { p = await io.protector.protect(privacy.mode, it.path, bytes, io.signal); } catch { p = { kind: "error" }; }
      }
      if (p.kind === "stop") {
        if (p.why === "aborted") { userAbort = true; return; }
        stopped = p.why;
        hold(it, "unavailable", { stop: p.why });
        return;
      }
      if (p.kind === "hold") { hold(it, p.why, p.places ? { places: p.places } : {}); return; }
      // Keine Meldung aus dem Pseudonymizer: sie kann Text des Dokuments tragen.
      if (p.kind === "error") { fail(it.path, new Error("the pseudonymizer failed")); return; }
      out = p.bytes;
      checked = p.checked;
      // Neu prüfen ohne Prüfung (Pseudonymizer mitten im Lauf gesperrt): die vorhandene Datei kann schon pseudonymisiert sein, Klartext käme darüber.
      if (checked === null && it.reason === "recheck") { hold(it, "unavailable"); return; }
    }
    if (opts.commands && markdown && (await bringsCommands(it, out)) && !opts.commands.approved(it.path, hash)) {
      hold(it, "commands", { hash });
      return;
    }
    if (privacy && checked === null) counts.plain = (counts.plain ?? 0) + 1;
    const vaultHash = out === bytes ? hash : sha256Hex(out);
    const target = it.vaultPath ?? it.path;
    const exists = it.vaultPath !== undefined;
    const temp = `${io.vault.tempPrefix}${tempSeq++}`;
    // Ordner, die erst dieser Schreibversuch anlegt: scheitert er, gehen sie wieder (`removeIfEmpty` lässt Gefülltes stehen).
    const made: string[] = [];
    const dropMade = async (): Promise<void> => {
      try {
        for (const d of made.reverse()) await io.vault.removeIfEmpty(d);
      } catch { /* best effort, der Fehler des Schreibens ist schon gemeldet */ }
    };
    try {
      // von innen nach außen, beim ersten vorhandenen Ordner ist Schluss
      for (const d of ancestorsOf(target).reverse()) {
        if ((await io.vault.stat(d)) !== null) break;
        made.unshift(d);
      }
      const dir = ancestorsOf(target).pop();
      if (dir !== undefined) await io.vault.mkdirp(dir);
      await io.vault.writeTemp(temp, out, src.mtime);
      const back = await io.vault.read(temp);
      if (!bytesEqual(back, out)) throw new Error("temp file does not match the source bytes");
    } catch (e) {
      await removeTemp(temp);
      await dropMade();
      fail(it.path, e);
      return;
    }
    const found = await lookAgain(it, target);
    if (found === "changed" || found === "unreadable") {
      await removeTemp(temp);
      await dropMade();
      distrust(it);
      fail(it.path, new Error(found === "changed" ? CHANGED : UNREADABLE));
      return;
    }
    try {
      if (exists && found !== "absent") await io.vault.remove(target);
    } catch (e) {
      await removeTemp(temp);
      fail(it.path, e);
      return;
    }
    try {
      await io.vault.replace(temp, target);
    } catch (e) {
      // Das Ziel fehlt jetzt (falls es vorher da war): der Eintrag entfällt, der nächste Lauf heilt es als new.
      delete next[it.path];
      await removeTemp(temp);
      await dropMade();
      fail(it.path, e);
      return;
    }
    let st: { size: number; mtime: number } | null = null;
    try { st = await io.vault.stat(target); } catch { st = null; }
    const entry: MirrorManifestEntry = {
      path: it.path, srcSize: src.size, srcMtime: src.mtime,
      size: st?.size ?? out.byteLength, mtime: st?.mtime ?? src.mtime, hash,
      ...(vaultHash !== hash ? { vaultHash } : {}),
      ...(checked !== null ? { checked } : {}),
    };
    next[it.path] = entry;
    if (it.cls === "new") counts.created++;
    else if (it.cls === "conflict") counts.overwritten++;
    else counts.updated++;
  }

  const pacer = createCooperativeYield({ yieldToUi: io.yieldToUi, everyMs: opts.yieldEveryMs, clock: opts.clock });
  let aborted = false;
  let done = 0;
  for (const it of work) {
    if (io.signal.aborted) { aborted = true; break; }
    try {
      if (it.cls === "delete") await deleteOne(it);
      else await writeOne(it);
    } catch (e) {
      fail(it.path, e);
    }
    if (userAbort) { aborted = true; break; }
    done++;
    if (opts.saveEvery > 0 && done % opts.saveEvery === 0) {
      try { await io.saveManifest({ ...next }); } catch (e) { fail("", e); }
    }
    await pacer.tick(() => io.onProgress(done, total));
  }
  if (!aborted) io.onProgress(done, total);
  try { await io.saveManifest({ ...next }); } catch (e) { fail("", e); }
  return { manifest: next, counts, aborted, errors, held, ...(stopped !== undefined ? { stopped } : {}) };
}
