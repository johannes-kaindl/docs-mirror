// vendored from obsidian-kit@0.151.0, src/apps/docs-mirror/core/apply.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { errorMessage } from "../../../kit/error-message";
import { createCooperativeYield, type NowPort } from "../../../kit/cooperative-yield";
import { sha256Hex } from "../../../kit/sha256";
import type { Manifest, ManifestEntry } from "./manifest";
import type { Plan, PlanItem, VaultPort } from "./plan";
import { splitFileName } from "../../../kit/rel-path";
import type { CheckLevel, HeldPlace, HoldReason, Protected, Protector } from "./protect";
import type { PseudonymizeBatchStopReason } from "../../../kit-obsidian/pseudonymizer-batch";
import type { RunCounts } from "./run-info";
import { bytesEqual } from "../../../kit/bytes-equal";

export interface ApplyIo {
  vault: VaultPort;
  /** Liest eine Quelldatei (Pfad wie in `PlanItem.path`); wirft, wenn sie fehlt. */
  readSource: (path: string) => Promise<Uint8Array>;
  yieldToUi: () => Promise<void>;
  signal: AbortSignal;
  onProgress(done: number, total: number): void;
  saveManifest(m: Manifest): Promise<void>;
  /** Pflicht, sobald `plan.privacy` gesetzt ist: fehlt er dann, wird keine Markdown-Datei geschrieben. */
  protector?: Protector;
}

export interface HeldFile {
  path: string;
  why: HoldReason;
  /** Art der Stellen, die die Kontrolle des Ergebnisses beanstandet hat. */
  places?: HeldPlace[];
  /** Bei `unavailable`: woran es lag. */
  stop?: PseudonymizeBatchStopReason;
  /** „Verlangt“: im Vault liegt aus einem früheren Lauf noch eine ungeprüfte Fassung dieser Datei, und sie bleibt. */
  stale?: true;
}

export interface ApplyOptions {
  /** Konflikte mit Inhaltsabweichung, die überschrieben werden dürfen (Pfad im Plan) oder alle. */
  overwrite: ReadonlySet<string> | "all";
  /** Das Manifest wird nach jeweils so vielen erledigten Einträgen zwischengespeichert. */
  saveEvery: number;
  /** Schrittweite des kooperativen Zeittors (Standard 250 ms); `0` = jede Runde. */
  yieldEveryMs?: number;
  clock?: NowPort;
}

export interface ApplyResult {
  manifest: Manifest;
  counts: RunCounts;
  aborted: boolean;
  errors: { path: string; message: string }[];
  /** Vom Pseudonymizer zurückgehaltene Dateien (nicht geschrieben; der nächste Lauf versucht sie neu). */
  held: HeldFile[];
  /** Gesetzt, wenn der Pseudonymizer für alle weiteren Dateien ausfiel. */
  stopped?: PseudonymizeBatchStopReason;
}

const parentOf = (p: string): string => p.split("/").slice(0, -1).join("/");

/** Führt einen Plan aus. Zuerst alle Löschungen, dann alle Schreibungen (eine Case-Umbenennung darf eine frisch
 *  geschriebene Datei nicht löschen). Jede Datei: Eltern anlegen, Temp-Datei schreiben, Temp gegen die gelesenen Bytes
 *  prüfen, bei bestehendem Ziel `remove`, dann `replace`. Ausfallmodus ist „Datei fehlt“, nie „Datei halb“.
 *  Löscht nur, was im Manifest steht; `vault-only` und nicht überschreibbare Konflikte (Groß-/Kleinschreibung,
 *  Typwechsel) fasst es nie an. Am Ende (auch nach Abbruch) wird das Teil-Manifest gespeichert. */
export async function applyPlan(plan: Plan, manifest: Manifest, io: ApplyIo, opts: ApplyOptions): Promise<ApplyResult> {
  const next: Manifest = { ...manifest };
  const counts: RunCounts = {
    created: 0, updated: 0, unchanged: 0, deleted: 0, overwritten: 0,
    skipped: plan.skipped.symlinks + plan.skipped.tooBig + plan.skipped.otherType, errors: 0,
  };
  const errors: { path: string; message: string }[] = [];
  const privacy = plan.privacy;
  const held: HeldFile[] = [];
  let stopped: PseudonymizeBatchStopReason | undefined;
  let userAbort = false;
  const hold = (it: PlanItem, why: HoldReason, detail: Pick<HeldFile, "places" | "stop"> = {}): void => {
    const stale = privacy?.mode === "required" && it.vaultPath !== undefined && it.entry?.checked !== "full" && (it.cls === "changed" || it.cls === "vault-modified");
    held.push({ path: it.path, why, ...detail, ...(stale ? { stale } : {}) });
    counts[why] = (counts[why] ?? 0) + 1;
    if (stale) counts.stale = (counts.stale ?? 0) + 1;
  };
  // Anhänge haben keinen Pfad im Plan: sie zählen für sich, „nicht prüfbar“ zählt nur, was darunter auch aufgelistet ist.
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

  const mayOverwrite = (it: PlanItem): boolean =>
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
    try { await io.vault.remove(name); } catch { /* best effort; clearTemp des nächsten Laufs räumt auf */ }
  };

  async function deleteOne(it: PlanItem): Promise<void> {
    // Nur Dateien aus dem Manifest dürfen gehen.
    if (!next[it.path]) { counts.skipped++; return; }
    const target = it.vaultPath ?? it.path;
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
      let dir = parentOf(target);
      while (dir !== "") {
        await io.vault.removeIfEmpty(dir);
        dir = parentOf(dir);
      }
    } catch (e) {
      fail(it.path, e);
    }
  }

  async function writeOne(it: PlanItem): Promise<void> {
    const src = it.src;
    if (!src) return;
    if (it.cls === "conflict" && !mayOverwrite(it)) { counts.skipped++; return; }
    const markdown = splitFileName(it.path).ext === "md";
    // „Verlangt“ schreibt nichts, was der Pseudonymizer nicht liest (der Plan lässt solche Dateien schon aus; zweite Schranke).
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
    let checked: CheckLevel | null = null;
    if (privacy && markdown) {
      let p: Protected;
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
    }
    if (privacy && checked === null) counts.plain = (counts.plain ?? 0) + 1;
    const vaultHash = out === bytes ? hash : sha256Hex(out);
    const target = it.vaultPath ?? it.path;
    const exists = it.vaultPath !== undefined;
    const temp = `.dmr-tmp-${tempSeq++}`;
    try {
      const dir = parentOf(target);
      if (dir !== "") await io.vault.mkdirp(dir);
      await io.vault.writeTemp(temp, out, src.mtime);
      const back = await io.vault.read(temp);
      if (!bytesEqual(back, out)) throw new Error("temp file does not match the source bytes");
    } catch (e) {
      await removeTemp(temp);
      fail(it.path, e);
      return;
    }
    try {
      if (exists) await io.vault.remove(target);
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
      fail(it.path, e);
      return;
    }
    let st: { size: number; mtime: number } | null = null;
    try { st = await io.vault.stat(target); } catch { st = null; }
    const entry: ManifestEntry = {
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
