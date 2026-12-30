// vendored from obsidian-kit@0.173.0, src/apps/docs-mirror/core/view-model.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { ConfirmReason, HeldFile, HeldPlace, HoldReason, Plan, PlanClass, PlanItem, RunInfo, RunStatus } from "./types";
import { MIRROR_PRIVACY_COUNT_KEYS } from "../../../kit/mirror-run";
import type { MirrorRunCounts } from "../../../kit/mirror-apply";
import { formatBytes } from "../../../kit/format-bytes";
import { getLang } from "../../../kit/i18n";
import { matchIgnore, parsePatterns, type IgnoreRule } from "../../../kit/ignore";
import { ancestorsOf } from "../../../kit/rel-path";
import { t, tn, type StringKey } from "../strings";

/** Mehr Pfade zeigt eine Gruppe nie: eine Gruppe mit tausenden Pfaden friert die Ansicht sonst ein. */
export const MAX_PATHS_PER_GROUP = 200;
/** So viele unlesbare Muster nennt der Hinweis beim Namen; die Zeile steht in einer schmalen Seitenleiste. */
const MAX_NAMED_PATTERNS = 5;

/** Teilmenge der `StatusPhase` aus `obsidian/status-indicator`; ein Lauf kennt keinen leeren Ausgangszustand ohne Symbol. */
export interface HeldGroup {
  id: HoldReason;
  label: string;
  paths: string[];
  more: string | null;
  notes?: Record<string, string>;
  /** Nur bei `commands` (eine Gruppe je Quellordner): der Ordner, warum die Dateien warten, und alle seine Pfade, auch die gekappten. */
  folder?: string;
  hint?: string;
  all?: string[];
}

export type ViewStatusPhase = "checking" | "ok" | "error" | "warning";
export type PrimaryAction = "sync" | "execute" | "cancel" | "settings";

export interface GroupRow {
  path: string;
  /** Begründung oder Hinweis zur Zeile (Text), sonst null. */
  note: string | null;
  /** Nur ein Konflikt ohne `reason` und mit Quelle darf auf ausdrücklichen Klick überschrieben werden. */
  overwritable: boolean;
}

export interface ViewGroup {
  cls: PlanClass;
  /** Zählform der Klasse, z. B. „2 new files“. */
  label: string;
  count: number;
  open: boolean;
  /** `nur im Vault` steht getrennt von den Gruppen, die der Lauf anfasst. */
  separate: boolean;
  hint: string | null;
  /** Höchstens `MAX_PATHS_PER_GROUP` Zeilen. */
  rows: GroupRow[];
  /** „… und N weitere“, wenn gekappt wurde. */
  more: string | null;
}

export interface ViewModel {
  status: RunStatus;
  statusText: string;
  statusPhase: ViewStatusPhase;
  lastRun: string | null;
  /** Die Überschrift der Ergebniskarte in zwei Teilen, damit die Ansicht die Zeitangabe als Ganzes umbrechen lässt. */
  lastRunLabel: string | null;
  lastRunTime: string | null;
  /** Die Karte des letzten Laufs ist nur sichtbar, solange kein Lauf läuft: sonst zeigte sie den vorigen Lauf neben dem laufenden. */
  showResult: boolean;
  lastError: string | null;
  /** Ordnermuster, die der Scan nicht liest und auslässt, als Satz; `null`, wenn alle lesbar sind. */
  patternNote: string | null;
  counterRows: { key: keyof MirrorRunCounts; label: string; value: number }[];
  hasPlan: boolean;
  groups: ViewGroup[];
  unchanged: number;
  notes: string[];
  /** Vom Pseudonymizer zurückgehaltene Dateien des letzten Laufs, je Grund eine Gruppe (nur solange kein Plan und kein Lauf sichtbar ist). */
  held: HeldGroup[];
  heldNotes: string[];
  reasons: string[];
  primary: PrimaryAction;
  primaryLabel: string;
  /** Zweiter Knopf neben „Plan ausführen“: neu planen. */
  secondary: "sync" | null;
  progress: RunProgress | null;
  progressText: string | null;
}

/** Fortschritt eines Laufs: Scan (`total` `null`), Vergleich (`phase` `"plan"`) oder Schreiben. */
export interface RunProgress { done: number; total: number | null; phase?: "plan" }

export interface ViewModelInput {
  status: RunStatus;
  last: RunInfo | null;
  plan: Plan | null;
  progress: RunProgress | null;
  waiting: boolean;
  reasons?: ConfirmReason[];
  held?: readonly HeldFile[];
  /** Ordnermuster der Einstellungen: sie bestimmen, zu welchem Quellordner eine wartende Datei gehört. */
  patterns?: readonly string[];
  /** Zeilen der Ordnermuster, die sich nicht lesen lassen (dieselbe Prüfung wie im Scan). */
  invalidPatterns?: readonly string[];
  /** Der Pseudonymizer ist eingeschaltet, kann aber seine Einstellungen nicht lesen (`pluginWaits`). */
  pseudonymizerWaits?: boolean;
}

const STATUS_LOOK: Record<RunStatus, { phase: ViewStatusPhase; key: StringKey }> = {
  "not-configured": { phase: "warning", key: "status.not-configured" },
  never: { phase: "warning", key: "status.never" },
  running: { phase: "checking", key: "status.running" },
  waiting: { phase: "warning", key: "status.waiting" },
  unreachable: { phase: "error", key: "status.unreachable" },
  error: { phase: "error", key: "status.error" },
  current: { phase: "ok", key: "status.current" },
  aborted: { phase: "warning", key: "status.aborted" },
};

/** Reihenfolge der Gruppen in der Vorschau; `unchanged` steht als Zahl, nicht als Gruppe. */
export const GROUP_ORDER: readonly PlanClass[] = ["new", "changed", "delete", "vault-modified", "conflict", "vault-only"];
const OPEN: ReadonlySet<PlanClass> = new Set<PlanClass>(["delete", "vault-modified"]);
/** Nur diese Schlüssel kann der Runner als Fehlertext eines Laufs speichern; alles andere (Altdaten, defekter Speicher) wird generisch. */
const KNOWN_ERRORS: ReadonlySet<string> = new Set(["status.unreachable", "notice.blocked.empty", "notice.failed", "notice.partial", "notice.pseudonymizerStopped", "notice.aborted"]);
const COUNTER_KEYS: (keyof MirrorRunCounts)[] = ["created", "updated", "unchanged", "deleted", "overwritten", "skipped", "errors"];

const GROUP_HINT: Partial<Record<PlanClass, StringKey>> = {
  "vault-modified": "plan.hint.vault-modified",
  conflict: "plan.hint.conflict",
  "vault-only": "plan.hint.vault-only",
};

const GUARD_TEXT: Record<Exclude<ConfirmReason, "settings-changed">, StringKey> = {
  "first-run": "guard.first-run",
  threshold: "guard.threshold",
  "total-size": "guard.total-size",
  conflicts: "guard.conflicts",
};

/** Texte der Bestätigungsgründe für die Vorschau (die Bestätigung nennt dieselben Sätze, siehe `guardTexts`). */
function reasonText(r: ConfirmReason): string {
  return r === "settings-changed" ? t("plan.hint.settings-changed") : t(GUARD_TEXT[r]);
}

/** Die Gründe der Bestätigung als Sätze, in der Reihenfolge des Vertrags (`ConfirmReason`). */
export function guardTexts(reasons: ConfirmReason[]): string[] {
  return reasons.map((r) => t(`guard.${r}`));
}

/** Woran es bei `unavailable` lag, in drei Fällen. */
const unavailableKind = (h: HeldFile): "absent" | "locked" | "unavailable" => (h.stop === "absent" || h.stop === "locked" ? h.stop : "unavailable");

const PLACE_TEXT: Record<HeldPlace, StringKey> = {
  "property-name": "place.property-name", comment: "place.comment", code: "place.code", link: "place.link", tag: "place.tag", outside: "place.outside",
};

/** Die Art der beanstandeten Stellen als Satz; nie ein Wert aus der Datei. */
function placesNote(h: HeldFile): string | null {
  return h.places === undefined ? null : t("held.places", h.places.map((p) => t(PLACE_TEXT[p])).join(", "));
}

function heldNote(h: HeldFile): string {
  if (h.why === "waiting") return t("plan.reason.waiting-review");
  if (h.why === "commands") return t("plan.reason.commands");
  if (h.why === "unavailable") return t(`plan.reason.${unavailableKind(h)}`);
  return placesNote(h) ?? t("plan.reason.not-checkable");
}

function noteOf(it: PlanItem, held: ReadonlyMap<string, HeldFile>): string | null {
  const h = held.get(it.path);
  if (h !== undefined && (it.cls === "new" || it.cls === "changed" || it.cls === "vault-modified")) return heldNote(h);
  if (it.reason !== undefined) return t(`plan.reason.${it.reason}`);
  return it.cls === "conflict" ? t("plan.reason.foreign") : null;
}

/** Die eine Regel, wer überschrieben werden darf: nur ein Konflikt ohne `reason` und mit Quelle, und nur auf Klick.
 *  `case-collision`, `type-change` und `unreadable` sind es nie. */
export function isOverwritable(it: PlanItem): boolean {
  return it.cls === "conflict" && it.reason === undefined && it.src !== undefined;
}

function rowOf(it: PlanItem, held: ReadonlyMap<string, HeldFile>): GroupRow {
  return { path: it.path, note: noteOf(it, held), overwritable: isOverwritable(it) };
}

function groupOf(cls: PlanClass, items: PlanItem[], held: ReadonlyMap<string, HeldFile>): ViewGroup {
  const shown = items.slice(0, MAX_PATHS_PER_GROUP);
  const rest = items.length - shown.length;
  const hintKey = GROUP_HINT[cls];
  return {
    cls,
    label: tn(`plan.${cls}`, items.length),
    count: items.length,
    open: OPEN.has(cls),
    separate: cls === "vault-only",
    hint: hintKey === undefined ? null : t(hintKey),
    rows: shown.map((i) => rowOf(i, held)),
    more: rest > 0 ? t("plan.more", rest) : null,
  };
}

/** Was das Pseudonymisieren an diesem Plan ändert, als Sätze (Vorschau und Bestätigung nennen dieselben). `waits`: das Plugin läuft, kann aber seine Einstellungen nicht lesen; dann schreibt auch „Wenn verfügbar“ keinen Klartext. */
export function privacyNotes(plan: Plan, waits = false): string[] {
  const p = plan.privacy;
  if (p === undefined) return [];
  const notes: string[] = [];
  if (!p.ready) notes.push(t(waits ? "plan.pseudonymizerWaits" : `plan.notReady.${p.mode}`));
  if (p.mode === "required") notes.push(t("plan.requiredScope"));
  if (p.unverifiable > 0) notes.push(tn("plan.unverifiable", p.unverifiable));
  if (p.leftover > 0) notes.push(tn("plan.leftover", p.leftover));
  if (p.plainOther > 0) notes.push(tn("plan.plainOther", p.plainOther));
  return notes;
}

/** Der Quellordner einer Datei: der oberste Ordner ihres Pfads, den ein Muster trifft (wie im Scan); ohne Treffer (Muster inzwischen geändert) ihr eigener Ordner. */
function sourceFolderOf(path: string, rules: readonly IgnoreRule[]): string {
  const dirs = ancestorsOf(path);
  return dirs.find((d) => matchIgnore(rules, d) !== null) ?? dirs[dirs.length - 1] ?? "";
}

/** Dateien mit neuen Befehlen, je Quellordner eine Gruppe: freigegeben wird je Datei oder je Ordner. */
function commandGroups(held: readonly HeldFile[], patterns: readonly string[]): HeldGroup[] {
  const rules = parsePatterns(patterns.join("\n")).rules;
  const folders = new Map<string, string[]>();
  for (const h of held) {
    if (h.why !== "commands") continue;
    const folder = sourceFolderOf(h.path, rules);
    const paths = folders.get(folder);
    if (paths) paths.push(h.path);
    else folders.set(folder, [h.path]);
  }
  return [...folders].sort(([a], [b]) => (a < b ? -1 : 1)).map(([folder, all]) => {
    const rest = all.length - MAX_PATHS_PER_GROUP;
    return {
      id: "commands", folder, all, hint: t("held.commandsHint"), label: tn("held.commands", all.length, folder),
      paths: all.slice(0, MAX_PATHS_PER_GROUP), more: rest > 0 ? t("plan.more", rest) : null,
    };
  });
}

function heldGroups(held: readonly HeldFile[]): HeldGroup[] {
  return (["waiting", "unverifiable", "unavailable"] as const).flatMap((why) => {
    const files = held.filter((h) => h.why === why);
    const first = files[0];
    if (first === undefined) return [];
    const rest = files.length - MAX_PATHS_PER_GROUP;
    const shown = files.slice(0, MAX_PATHS_PER_GROUP);
    const notes = Object.fromEntries(shown.flatMap((h): [string, string][] => { const note = placesNote(h); return note === null ? [] : [[h.path, note]]; }));
    return [{
      id: why, label: tn(`held.${why === "unavailable" ? unavailableKind(first) : why}`, files.length), paths: shown.map((h) => h.path),
      more: rest > 0 ? t("plan.more", rest) : null, ...(Object.keys(notes).length > 0 ? { notes } : {}),
    }];
  });
}

/** „Verlangt“: zurückgehaltene Dateien, deren ungeprüfte Fassung aus einem früheren Lauf im Vault liegen bleibt. */
function staleNotes(held: readonly HeldFile[]): string[] {
  const n = held.filter((h) => h.stale).length;
  return n > 0 ? [tn("held.stale", n)] : [];
}

function planParts(plan: Plan, held: ReadonlyMap<string, HeldFile>, waits: boolean): { groups: ViewGroup[]; notes: string[] } {
  const groups: ViewGroup[] = [];
  for (const cls of GROUP_ORDER) {
    const items = plan.items.filter((i) => i.cls === cls);
    if (items.length > 0) groups.push(groupOf(cls, items, held));
  }
  const notes: string[] = [];
  if (plan.unchecked > 0) notes.push(tn("plan.unchecked", plan.unchecked));
  notes.push(...privacyNotes(plan, waits));
  const sep = getLang() === "de" ? "," : ".";
  notes.push(t("plan.mirrorSize", formatBytes(plan.mirrorBytes, { decimalSeparator: sep })));
  return { groups, notes };
}

function patternNote(invalid: readonly string[]): string | null {
  if (invalid.length === 0) return null;
  const rest = invalid.length - MAX_NAMED_PATTERNS;
  const named = invalid.slice(0, MAX_NAMED_PATTERNS).join(", ");
  return tn("view.invalidPatterns", invalid.length, rest > 0 ? `${named} ${t("plan.more", rest)}` : named);
}

function primaryOf(status: RunStatus, waiting: boolean): { primary: PrimaryAction; label: StringKey; secondary: "sync" | null } {
  if (status === "running") return { primary: "cancel", label: "view.cancel", secondary: null };
  if (status === "not-configured") return { primary: "settings", label: "view.openSettings", secondary: null };
  if (waiting) return { primary: "execute", label: "view.runPlan", secondary: "sync" };
  return { primary: "sync", label: "view.syncNow", secondary: null };
}

/** Rein: Zustand rein, alles Sichtbare raus (UI-STANDARD §6). Die Ansicht entscheidet nichts. */
export function buildViewModel(input: ViewModelInput, fmt: { time(ms: number): string }): ViewModel {
  const look = STATUS_LOOK[input.status];
  const last = input.last;
  // „Aktuell“ allein verschwiege die ungeprüften Altfassungen.
  const stale = input.status === "current" ? (last?.counts.stale ?? 0) : 0;
  const statusText = stale > 0 ? tn("status.stale", stale) : t(look.key);
  const parts = input.plan === null ? { groups: [], notes: [] } : planParts(input.plan, new Map((input.held ?? []).map((h) => [h.path, h])), input.pseudonymizerWaits ?? false);
  const act = primaryOf(input.status, input.waiting);
  const progress = input.status === "running" ? input.progress : null;
  return {
    status: input.status,
    statusText,
    statusPhase: stale > 0 ? "warning" : look.phase,
    lastRun: last === null ? null : `${t("view.lastRun")}: ${fmt.time(last.at)}`,
    lastRunLabel: last === null ? null : t("view.lastRun"),
    lastRunTime: last === null ? null : fmt.time(last.at),
    showResult: last !== null && input.status !== "running",
    lastError: last !== null && !last.ok && last.error !== undefined ? t(KNOWN_ERRORS.has(last.error) ? (last.error as StringKey) : "notice.failed") : null,
    patternNote: patternNote(input.invalidPatterns ?? []),
    // Die Zähler des Pseudonymisierens erscheinen nur, wenn sie etwas zählen: wer es nicht nutzt, sieht die Karte wie bisher.
    counterRows: last === null ? [] : [...COUNTER_KEYS, ...MIRROR_PRIVACY_COUNT_KEYS.filter((k) => (last.counts[k] ?? 0) > 0)].map((key) => ({ key, label: t(`count.${key}`), value: last.counts[key] ?? 0 })),
    held: input.plan === null && input.status !== "running" ? [...commandGroups(input.held ?? [], input.patterns ?? []), ...heldGroups(input.held ?? [])] : [],
    heldNotes: input.plan === null && input.status !== "running" ? staleNotes(input.held ?? []) : [],
    hasPlan: input.plan !== null,
    groups: parts.groups,
    unchanged: input.plan === null ? 0 : input.plan.counts.unchanged,
    notes: parts.notes,
    reasons: (input.reasons ?? []).map(reasonText),
    primary: act.primary,
    primaryLabel: t(act.label),
    secondary: act.secondary,
    progress,
    progressText: progress === null ? null : progress.phase === "plan" && progress.total !== null ? t("view.comparing", progress.done, progress.total) : progress.total === null ? t("view.scanning", progress.done) : t("view.progress", progress.done, progress.total),
  };
}
