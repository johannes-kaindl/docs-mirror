// vendored from code-kit@0.152.0, src/ts/pure/mirror-run.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** One-way mirror, one run: load the device state, scan, plan, safeguards, ask (`waiting`) or apply, store the result. One run at a time; `run` and
 *  `execute` never throw on a failing source or store. `MirrorRunInfo.error` holds the stable codes `notice.failed`, `notice.partial`,
 *  `notice.pseudonymizerStopped`, `notice.aborted`, `notice.blocked.empty` and `status.unreachable` (stored on devices, so they keep their origin's spelling). Pure.
 *  Origin: obsidian-kit `apps/docs-mirror/core/{runner,run-info}.ts` and `validateRoot` of `settings.ts` (Welle 48); the place of the vault is
 *  `path-location` `locatePath`. */
import { createBusyGuard } from "./busy-guard";
import { createCooperativeYield } from "./cooperative-yield";
import { applyMirrorPlan, type MirrorApplyOptions, type MirrorHeldFile, type MirrorProtector, type MirrorRunCounts } from "./mirror-apply";
import type { MirrorManifest } from "./mirror-manifest";
import { buildMirrorPlan, checkMirrorGuards, mirrorFingerprint, type MirrorConfirmReason, type MirrorPlan, type MirrorPlanClass, type MirrorVaultPort } from "./mirror-plan";
import { scanMirrorSource, type MirrorSettings, type MirrorSourcePort } from "./mirror-scan";
import { locatePath } from "./path-location";

export interface MirrorRunInfo {
  at: number;
  ok: boolean;
  error?: string;
  counts: MirrorRunCounts;
  fingerprint: string;
}

export type MirrorRunStatus = "not-configured" | "never" | "running" | "waiting" | "unreachable" | "error" | "current";

const COUNT_KEYS = ["created", "updated", "unchanged", "deleted", "overwritten", "skipped", "errors"] as const;
/** Spätere Zähler: fehlen in gespeicherten Läufen. */
export const MIRROR_PRIVACY_COUNT_KEYS = ["waiting", "unverifiable", "unavailable", "attachments", "stale", "plain", "commands"] as const;

/** Liest die letzte Lauf-Info; bei jedem Defekt null (der Status fällt dann auf „nie gelaufen“). */
export function parseMirrorRunInfo(raw: unknown): MirrorRunInfo | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.at !== "number" || !Number.isFinite(o.at)) return null;
  if (typeof o.ok !== "boolean") return null;
  if (typeof o.fingerprint !== "string") return null;
  if (o.error !== undefined && typeof o.error !== "string") return null;
  const c = o.counts;
  if (typeof c !== "object" || c === null) return null;
  const cr = c as Record<string, unknown>;
  const counts = {} as MirrorRunCounts;
  for (const k of COUNT_KEYS) {
    const v = cr[k];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return null;
    counts[k] = v;
  }
  for (const k of MIRROR_PRIVACY_COUNT_KEYS) {
    const v = cr[k];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) counts[k] = v;
  }
  const info: MirrorRunInfo = { at: o.at, ok: o.ok, counts, fingerprint: o.fingerprint };
  if (typeof o.error === "string") info.error = o.error;
  return info;
}

/** Feste Reihenfolge: nicht eingerichtet, läuft, wartet, nicht erreichbar, nie gelaufen, Fehler, aktuell. */
export function mirrorStatusOf(input: {
  configured: boolean;
  running: boolean;
  waiting: boolean;
  last: MirrorRunInfo | null;
  reachable: boolean;
}): MirrorRunStatus {
  if (!input.configured) return "not-configured";
  if (input.running) return "running";
  if (input.waiting) return "waiting";
  if (!input.reachable) return "unreachable";
  if (input.last === null) return "never";
  if (!input.last.ok) return "error";
  return "current";
}

export type MirrorRootCheck = { ok: true; root: string } | { ok: false; problem: "empty" | "relative" | "tilde" };

/** Rein, ohne `fs`: trimmt, lehnt leer, `~` und relative Pfade ab, entfernt Trennzeichen am Ende. */
export function validateMirrorRoot(raw: string): MirrorRootCheck {
  const text = raw.trim();
  if (text === "") return { ok: false, problem: "empty" };
  if (text.startsWith("~")) return { ok: false, problem: "tilde" };
  const drive = /^[A-Za-z]:[\\/]/.test(text);
  if (!text.startsWith("/") && !drive) return { ok: false, problem: "relative" };
  const stripped = text.replace(/[\\/]+$/, "");
  const root = stripped === "" ? "/" : /^[A-Za-z]:$/.test(stripped) ? text.slice(0, 3) : stripped;
  return { ok: true, root };
}

/** Gerätelokaler Zustand (Wurzelpfad, MirrorManifest, Fingerabdruck, letzter Lauf). */
export interface MirrorDeviceState {
  load: () => Promise<{ root: string; manifest: MirrorManifest | null; fingerprint: string | null; last: MirrorRunInfo | null }>;
  save: (p: Partial<{ manifest: MirrorManifest; fingerprint: string; last: MirrorRunInfo }>) => Promise<void>;
}

export interface MirrorRunnerDeps<Stop extends string = string, Place = unknown> {
  source: MirrorSourcePort;
  readSource: (path: string) => Promise<Uint8Array>;
  vault: MirrorVaultPort;
  state: MirrorDeviceState;
  settings: () => MirrorSettings;
  yieldToUi: () => Promise<void>;
  now: () => number;
  /** Basispfad des Vaults im Dateisystem (der Host bestimmt ihn je Lauf); `null`/fehlend = unbekannt. Liegt der Vault
   *  unter der Wurzel, schließt der Scan ihn aus; ist er die Wurzel, blockiert der Lauf. */
  vaultBasePath?: () => string | null;
  /** Löst Wurzel und Vault-Basispfad vor dem Vergleich auf (Symlinks); der Host liefert sie über das Dateisystem. Fehlt sie, gelten die Pfade als Text. */
  resolvePaths?: (root: string, vaultBase: string | null) => { root: string; vaultBase: string | null };
  /** Schrittweite des kooperativen Zeittors im Scan (Standard 250 ms); `0` = jede Runde. Nur für Tests. */
  paceEveryMs?: number;
  /** Die Pseudonymisierung; der Schalter steht in den Einstellungen. Fehlt sie bei eingeschaltetem Schalter, wird keine Markdown-Datei geschrieben. */
  protector?: MirrorProtector<Stop, Place>;
  /** Freigabe neuer Befehle, weitergereicht an `applyMirrorPlan` (auch beim Lauf beim Start). Fehlt sie, wird nichts deswegen zurückgehalten. */
  commands?: MirrorApplyOptions["commands"];
}

export type MirrorRunOutcome<Stop extends string = string> =
  | { kind: "busy" }
  | { kind: "blocked"; reason: "not-configured" | "vault-is-root" | "source-unreachable" | "source-empty" }
  | { kind: "waiting"; plan: MirrorPlan; reasons: MirrorConfirmReason[] }
  | { kind: "done"; info: MirrorRunInfo; aborted: boolean; stopped?: Stop | "aborted" | "not-ready" };

/** `total` ist `null`, solange der Scan läuft: gezählt werden gelesene Einträge, die Gesamtzahl steht erst nach dem MirrorPlan fest. */
/** `phase` ist `"plan"` beim Vergleichen von Quelle, MirrorManifest und Vault (Gesamtzahl bekannt); ohne Angabe: Scan (`total` `null`) oder Schreiben. */
export type MirrorProgress = (done: number, total: number | null, phase?: "plan") => void;

export interface MirrorRunner<Stop extends string = string, Place = unknown> {
  run(mode: "manual" | "startup", signal: AbortSignal, onProgress?: MirrorProgress): Promise<MirrorRunOutcome<Stop>>;
  execute(overwrite: ReadonlySet<string> | "all", signal: AbortSignal, onProgress?: MirrorProgress): Promise<MirrorRunOutcome<Stop>>;
  pending(): MirrorPlan | null;
  /** Im letzten ausgeführten Lauf zurückgehaltene Dateien (nur im Speicher: ihre Pfade werden nie abgelegt). */
  held(): readonly MirrorHeldFile<Stop, Place>[];
  isBusy(): boolean;
}

type Loaded = Awaited<ReturnType<MirrorDeviceState["load"]>>;

const SAVE_EVERY = 50;
const ZERO: MirrorRunCounts = { created: 0, updated: 0, unchanged: 0, deleted: 0, overwritten: 0, skipped: 0, errors: 0 };
const ABORTED = new Error("aborted");
const GUARDED: MirrorPlanClass[] = ["delete", "conflict", "vault-modified"];

/** Gleicher MirrorPlan im Sinn der Bestätigung: gleiche Zähler UND gleiche Pfade in den Klassen, die der Mensch gesehen hat.
 *  Die Bestätigungsgründe prüft `start` zusätzlich (ein neuer Grund bei gleichem MirrorPlan fragt erneut). */
function samePlan(a: MirrorPlan, b: MirrorPlan): boolean {
  for (const k of Object.keys(a.counts) as MirrorPlanClass[]) if (a.counts[k] !== b.counts[k]) return false;
  // Ein gewechselter Schalter oder ein inzwischen fehlender Pseudonymizer ändert, WAS geschrieben wird: dann erneut fragen.
  if (a.privacy?.mode !== b.privacy?.mode || a.privacy?.ready !== b.privacy?.ready || a.privacy?.unverifiable !== b.privacy?.unverifiable) return false;
  for (const cls of GUARDED) {
    const pa = a.items.filter((i) => i.cls === cls).map((i) => JSON.stringify([i.path, i.seen?.size, i.seen?.mtime, i.seen?.hash])).sort();
    const pb = b.items.filter((i) => i.cls === cls).map((i) => JSON.stringify([i.path, i.seen?.size, i.seen?.mtime, i.seen?.hash])).sort();
    if (pa.length !== pb.length || pa.some((p, i) => p !== pb[i])) return false;
  }
  return true;
}

export function createMirrorRunner<Stop extends string = string, Place = unknown>(deps: MirrorRunnerDeps<Stop, Place>): MirrorRunner<Stop, Place> {
  type Outcome = MirrorRunOutcome<Stop>;
  const guard = createBusyGuard();
  let pendingPlan: MirrorPlan | null = null;
  let pendingReasons: MirrorConfirmReason[] = [];
  let lastHeld: MirrorHeldFile<Stop, Place>[] = [];

  const failed = (fingerprint: string, error: string): MirrorRunInfo => ({
    at: deps.now(), ok: false, error, counts: { ...ZERO }, fingerprint,
  });

  type Prepared =
    | { kind: "aborted" }
    | { kind: "blocked"; reason: "source-unreachable" | "source-empty" }
    | { kind: "failed"; info: MirrorRunInfo }
    | { kind: "ready"; plan: MirrorPlan; confirm: MirrorConfirmReason[]; fingerprint: string; manifest: MirrorManifest };

  /** Speichert best effort; false, wenn der Speicher wirft (der Aufrufer meldet dann einen Fehler statt zu werfen). */
  const trySave = async (p: Parameters<MirrorDeviceState["save"]>[0]): Promise<boolean> => {
    try { await deps.state.save(p); return true; } catch { return false; }
  };

  /** Scan, MirrorPlan, Sicherungen. Wirft nie (auch nicht, wenn das Speichern wirft); Fehler und Sperren werden gespeichert (`last`), das MirrorManifest bleibt unberührt. */
  async function prepare(load: Loaded, root: string, skipPaths: string[], signal: AbortSignal, onProgress: MirrorProgress | undefined): Promise<Prepared> {
    const settings = deps.settings();
    const fingerprint = mirrorFingerprint(settings, root);
    if (signal.aborted) return { kind: "aborted" };
    try {
      const pacer = createCooperativeYield({ yieldToUi: deps.yieldToUi, everyMs: deps.paceEveryMs });
      let seen = 0;
      const scan = await scanMirrorSource(deps.source, settings, async () => {
        seen++;
        // Der Scan meldet gelesene Einträge, damit ein Stillstand von langer Arbeit unterscheidbar bleibt (Befund 2026-10-31).
        await pacer.tick(() => onProgress?.(seen, null));
        if (signal.aborted) throw ABORTED;
      }, { skipPaths });
      const manifest = load.manifest ?? {};
      // Die Planung liest und hasht vorhandene Dateien auf dem Hauptthread: gleiche Pausen, Abbruchprüfung und
      // Fortschritt (mit bekannter Gesamtzahl) wie im Scan.
      let planned = 0;
      const plannedTotal = scan.files.length + Object.keys(manifest).length;
      const mode = settings.pseudonymize;
      const plan = await buildMirrorPlan({
        scan, manifest, vault: deps.vault, readSource: deps.readSource,
        privacy: { mode, ready: mode !== "off" && (deps.protector?.ready() ?? false) },
        step: async () => {
          planned++;
          await pacer.tick(() => onProgress?.(planned, plannedTotal, "plan"));
          if (signal.aborted) throw ABORTED;
        },
      });
      const g = checkMirrorGuards(plan, {
        hadManifest: load.manifest !== null,
        manifestSize: Object.keys(manifest).length,
        // Ohne gespeicherten Fingerabdruck bei vorhandenem MirrorManifest (abgebrochener erster Lauf) gilt: geändert.
        fingerprintChanged: load.manifest !== null && load.fingerprint !== fingerprint,
      }, settings);
      if (g.blocked !== null) {
        const key = g.blocked === "source-unreachable" ? "status.unreachable" : "notice.blocked.empty";
        pendingPlan = null;
        await trySave({ last: failed(fingerprint, key) });
        return { kind: "blocked", reason: g.blocked };
      }
      return { kind: "ready", plan, confirm: g.confirm, fingerprint, manifest };
    } catch (e) {
      if (e === ABORTED) return { kind: "aborted" };
      pendingPlan = null;
      const info = failed(fingerprint, "notice.failed");
      await trySave({ last: info });
      return { kind: "failed", info };
    }
  }

  async function perform(
    plan: MirrorPlan, manifest: MirrorManifest, fingerprint: string,
    overwrite: ReadonlySet<string> | "all", signal: AbortSignal, onProgress: MirrorProgress | undefined,
  ): Promise<Outcome> {
    pendingPlan = null;
    let info: MirrorRunInfo;
    let aborted = false;
    let stopped: Stop | "aborted" | "not-ready" | undefined;
    lastHeld = [];
    try {
      const r = await applyMirrorPlan(plan, manifest, {
        vault: deps.vault,
        readSource: deps.readSource,
        yieldToUi: deps.yieldToUi,
        signal,
        onProgress: onProgress ?? (() => {}),
        saveManifest: (m) => deps.state.save({ manifest: m }),
        protector: deps.protector,
      }, { overwrite, saveEvery: SAVE_EVERY, commands: deps.commands });
      aborted = r.aborted;
      info = { at: deps.now(), ok: r.counts.errors === 0, counts: r.counts, fingerprint };
      if (r.counts.errors > 0) info.error = "notice.partial";
      lastHeld = r.held;
      stopped = r.stopped;
      // Angehalten ist kein Erfolg: es fehlt etwas, das nur der Nutzer beheben kann.
      if (stopped !== undefined) { info.ok = false; info.error = "notice.pseudonymizerStopped"; }
      else if (aborted && info.ok) { info.ok = false; info.error = "notice.aborted"; }
    } catch {
      info = failed(fingerprint, "notice.failed");
    }
    // Der Fingerabdruck gilt erst für einen vollständig ausgeführten MirrorPlan: ein Abbruch lässt den alten stehen.
    const saved = !aborted && info.error !== "notice.failed"
      ? await trySave({ fingerprint, last: info })
      : await trySave({ last: info });
    if (!saved) info = failed(fingerprint, "notice.failed");
    return { kind: "done", info, aborted, ...(stopped !== undefined ? { stopped } : {}) };
  }

  async function start(
    mode: "run" | "execute", overwrite: ReadonlySet<string> | "all", signal: AbortSignal, onProgress?: MirrorProgress,
  ): Promise<Outcome> {
    const load = await deps.state.load();
    const rootCheck = validateMirrorRoot(load.root);
    if (!rootCheck.ok) return { kind: "blocked", reason: "not-configured" };
    const rawBase = deps.vaultBasePath?.() ?? null;
    const resolved = deps.resolvePaths?.(rootCheck.root, rawBase) ?? { root: rootCheck.root, vaultBase: rawBase };
    const where = locatePath(resolved.root, resolved.vaultBase);
    if (where.kind === "same") return { kind: "blocked", reason: "vault-is-root" };
    const prep = await prepare(load, rootCheck.root, where.kind === "below" ? [where.rel] : [], signal, onProgress);
    if (prep.kind === "blocked") return { kind: "blocked", reason: prep.reason };
    if (prep.kind === "aborted") {
      // Vor dem Scan abgebrochen: nichts gelesen, nichts gespeichert.
      return { kind: "done", info: { at: deps.now(), ok: true, counts: { ...ZERO }, fingerprint: mirrorFingerprint(deps.settings(), rootCheck.root) }, aborted: true };
    }
    if (prep.kind === "failed") return { kind: "done", info: prep.info, aborted: false };
    const { plan, confirm, fingerprint, manifest } = prep;
    if (mode === "run") {
      if (confirm.length > 0) {
        pendingPlan = plan;
        pendingReasons = confirm;
        return { kind: "waiting", plan, reasons: confirm };
      }
    } else if (pendingPlan === null ? confirm.length > 0 : !samePlan(pendingPlan, plan) || confirm.some((r) => !pendingReasons.includes(r))) {
      pendingPlan = plan;
      pendingReasons = confirm;
      return { kind: "waiting", plan, reasons: confirm };
    }
    return perform(plan, manifest, fingerprint, mode === "run" ? new Set() : overwrite, signal, onProgress);
  }

  async function guarded(fn: () => Promise<Outcome>): Promise<Outcome> {
    if (!guard.tryAcquire()) return { kind: "busy" };
    try {
      return await fn();
    } finally {
      guard.release();
    }
  }

  return {
    run: (_mode, signal, onProgress) => guarded(() => start("run", new Set(), signal, onProgress)),
    execute: (overwrite, signal, onProgress) => guarded(() => start("execute", overwrite, signal, onProgress)),
    pending: () => pendingPlan,
    held: () => lastHeld,
    isBusy: () => guard.isBusy(),
  };
}
