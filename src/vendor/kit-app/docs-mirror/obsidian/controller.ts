// vendored from obsidian-kit@0.168.0, src/apps/docs-mirror/obsidian/controller.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { ABORTED_ERROR, type ConfirmReason, type Plan, type Progress, type RunInfo, type RunOutcome, type RunStatus, type Runner, type RunnerDeps } from "../core/types";
import { createSignal } from "../../../kit/typed-emitter";
import { createMirrorRunner, mirrorStatusOf, type MirrorRootCheck, validateMirrorRoot } from "../../../kit/mirror-run";
import { applyMirrorPlan } from "../../../kit/mirror-apply";
import { buildMirrorPlan, mirrorFingerprint } from "../../../kit/mirror-plan";
import { parsePatterns } from "../../../kit/ignore";
import { scanMirrorSource } from "../../../kit/mirror-scan";
import { locatePath } from "../../../kit/path-location";
import { createCooperativeYield } from "../../../kit/cooperative-yield";
import { FileSystemAdapter, Notice, Platform, type App, type Plugin } from "obsidian";
import { t, tn } from "../strings";
import type { CliRegistration } from "../../../kit-obsidian/cli-actions";
import { registerDocsMirrorCli } from "./cli";
import { loadSettings, type DocsMirrorSettings } from "../core/settings";
import { buildViewModel, isOverwritable, type RunProgress, type ViewModel } from "../core/view-model";
import { confirmRun } from "./confirm-run";
import { createDeviceState } from "./device-state";
import { DocsMirrorSettingTab, type SettingsHost } from "./settings-tab";
import { createFolderReadPort, desktopRealPath, type FolderReadPort } from "../../../kit-obsidian/folder-read-port";
import { pluginDir } from "../../../kit-obsidian/plugin-dir";
import { createVaultPort } from "./vault-io";
import { createProtector } from "./protect";
import { resolvePseudonymizerCallStrings } from "../../../kit-obsidian/pseudonymizer-call-strings";
import { activateView, DocsMirrorView, VIEW_TYPE_DOCS_MIRROR, type DocsMirrorHost } from "./view";
import { formatBytes } from "../../../kit/format-bytes";
import { getLang } from "../../../kit/i18n";
import { openPluginSettings } from "../../../kit-obsidian/plugin-settings";
import { createMacrotaskPause } from "../../../kit/macrotask-pause";
import { addOpenSidebarCommand } from "../../../kit-obsidian/sidebar-view";

/** Wartezeit nach `onLayoutReady`, bevor der Startlauf beginnt: der Vault-Start bleibt davon unberührt. */
const STARTUP_DELAY_MS = 2000;

/** Zustand und Abläufe von Docs Mirror; er ist der schmale Host der Ansicht und des Einstellungs-Tabs (beide kennen nur diese Verträge). `mountDocsMirror` legt ihn an, die Plugin-Klasse im Repo ruft nur das. */
export class DocsMirrorController implements DocsMirrorHost, SettingsHost {
  settings: DocsMirrorSettings = loadSettings(null);
  /** Die gerätelokale Wurzel; leer, solange dieses Gerät nichts eingerichtet hat. */
  root = "";
  /** Über `window`, nicht über Node-Timer (Obsidian-Vorgabe); als Feld austauschbar für Tests. */
  timers: { set(cb: () => void, ms: number): number; clear(id: number): void } = {
    set: (cb, ms) => window.setTimeout(cb, ms),
    clear: (id) => { window.clearTimeout(id); },
  };
  /** Baut den Runner; austauschbar für Tests. */
  makeRunner: (deps: RunnerDeps) => Runner = createMirrorRunner;
  /** Ergebnis der Anmeldung am Obsidian-CLI (leer, wo die App `registerCliHandler` nicht kennt). */
  cli!: CliRegistration;

  private runner!: Runner;
  private device!: ReturnType<typeof createDeviceState>;
  private last: RunInfo | null = null;
  private running = false;
  private confirming = false;
  private progress: RunProgress | null = null;
  private waitingReasons: ConfirmReason[] = [];
  private abort: AbortController | null = null;
  /** Seit dem letzten Lauf über „Prüfen“ geschrieben: der Runner führt sie noch als zurückgehalten. */
  private readonly reviewed = new Set<string>();
  private deps!: RunnerDeps;
  private runSource: FolderReadPort | null = null;
  private startupTimer: number | null = null;
  private unloaded = false;
  private readonly macrotask = createMacrotaskPause();
  private warnedLarge = false;
  private savedJson = "";
  private readonly changes = createSignal({ onListenerError: (e) => { console.error("docs-mirror: a subscriber failed", e); } });

  private settingTab: DocsMirrorSettingTab | null = null;

  constructor(readonly plugin: Plugin) {}

  private get app(): App { return this.plugin.app; }

  /** Lädt Einstellungen und Gerätestand und registriert Ansicht, Befehle, Ribbon und Einstellungs-Tab; die Sprache setzt der Aufrufer vorher (`mountDocsMirror`). */
  async load(): Promise<void> {
    this.settings = loadSettings(await this.plugin.loadData());
    this.savedJson = JSON.stringify(this.settings);

    this.device = createDeviceState(this.app, this.plugin.manifest.id, { onLargeManifest: (bytes) => { this.warnLarge(bytes); } });
    const state = await this.device.load();
    this.root = state.root;
    this.last = state.last;

    const tempDir = `${pluginDir(this.plugin)}/tmp`;
    // Die Quelle hängt an der Wurzel von jetzt, nicht an der beim Start: ein Wurzelwechsel gilt ab dem nächsten Lauf.
    // Die Wurzel gilt je Lauf: `perform` baut den Quellanschluss einmal; ein Wurzelwechsel mitten im Lauf wirkt erst im nächsten.
    const source = (): FolderReadPort => this.runSource ?? createFolderReadPort(this.root);
    this.deps = {
      source: { readdir: (rel) => source().readdir(rel) },
      readSource: (path) => source().readFile(path),
      vault: createVaultPort(this.app, tempDir),
      state: this.device,
      settings: () => this.settings,
      yieldToUi: () => this.macrotask.pause(),
      now: () => Date.now(),
      // Das Basis-Verzeichnis des Vaults kennt nur der Desktop-Adapter; der Kern bekommt nur den Pfad (kein fs im Kern).
      vaultBasePath: () => {
        const adapter = this.app.vault.adapter;
        return adapter instanceof FileSystemAdapter ? adapter.getBasePath() : null;
      },
      // Symlinks und andere Schreibweisen löst nur das Dateisystem auf; der Kern vergleicht danach Text.
      // Symlinks und `/tmp` gegen `/private/tmp` auflösen, damit der Kern Wurzel und Vault als Text vergleichen kann.
      resolvePaths: (root, vaultBase) => ({ root: desktopRealPath(root), vaultBase: vaultBase === null ? null : desktopRealPath(vaultBase) }),
      // Der Pseudonymizer dieses Vaults (des Ziels); der Schalter steht in den Einstellungen.
      protector: createProtector(this.app, this.plugin.manifest.id),
    };
    this.runner = this.makeRunner(this.deps);

    this.plugin.registerView(VIEW_TYPE_DOCS_MIRROR, (leaf) => new DocsMirrorView(leaf, this));
    addOpenSidebarCommand(this.plugin, { id: "open", lang: getLang(), open: () => { void activateView(this.app); } });
    this.plugin.addCommand({ id: "sync-now", name: t("command.syncNow"), callback: () => { this.syncNow(); } });
    this.plugin.addCommand({ id: "show-plan", name: t("command.showPlan"), callback: () => { void this.showPlan(); } });
    this.plugin.addCommand({
      id: "recheck", name: t("command.recheck"),
      checkCallback: (checking) => {
        if (this.settings.pseudonymize === "off" || !this.isConfigured()) return false;
        if (!checking) void this.recheck();
        return true;
      },
    });
    this.plugin.addRibbonIcon("folder-sync", t("command.open"), () => { void activateView(this.app); });
    this.settingTab = new DocsMirrorSettingTab(this.app, this.plugin, this);
    this.plugin.addSettingTab(this.settingTab);
    this.cli = registerDocsMirrorCli(this.plugin, this);

    // Der Startlauf beginnt erst, wenn der Arbeitsbereich steht, und nach einer Atempause; er öffnet nie ein Modal.
    if (this.settings.syncOnStart) {
      this.app.workspace.onLayoutReady(() => {
        if (this.unloaded) return;
        this.startupTimer = this.timers.set(() => { this.startupTimer = null; if (this.unloaded || this.running || this.confirming || this.runner.pending() !== null) return; void this.perform("startup", (s, p) => this.runner.run("startup", s, p)); }, STARTUP_DELAY_MS);
      });
    }
  }

  unload(): void {
    this.unloaded = true;
    if (this.startupTimer !== null) {
      this.timers.clear(this.startupTimer);
      this.startupTimer = null;
    }
    // Ein laufender Lauf hört auf, bevor das Plugin verschwindet: die Datei, an der er schreibt, wird fertig, die nächste nicht begonnen.
    this.abort?.abort();
    this.macrotask.close();
    this.changes.clear();
  }

  /* ── Host der Ansicht ───────────────────────────────────── */

  viewModel(): ViewModel {
    const pending = this.waitingPlan();
    return buildViewModel({
      status: this.status(),
      last: this.last,
      plan: pending?.plan ?? null,
      progress: this.progress,
      waiting: pending !== null,
      reasons: pending?.reasons ?? [],
      held: this.runner.held().filter((h) => !this.reviewed.has(h.path)),
      invalidPatterns: parsePatterns(this.settings.patterns.join("\n")).invalid,
    }, { time: (ms) => new Date(ms).toLocaleString(getLang()) });
  }

  /* ── Auskunft (Ansicht und CLI) ─────────────────────────── */

  /** Der Plan, der auf eine Bestätigung wartet, mit seinen Gründen; während eines Laufs wartet keiner. */
  waitingPlan(): { plan: Plan; reasons: ConfirmReason[] } | null {
    const plan = this.runner.pending();
    return this.running || plan === null ? null : { plan, reasons: [...this.waitingReasons] };
  }

  status(): RunStatus {
    const last = this.last;
    const status = mirrorStatusOf({
      configured: validateMirrorRoot(this.root).ok,
      running: this.running,
      waiting: this.waitingPlan() !== null,
      last,
      reachable: !(last !== null && !last.ok && last.error === "status.unreachable"),
    });
    // Ein beim Schreiben abgebrochener Lauf ist weder „Aktuell“ noch ein Fehler: er sagt, dass der nächste nachholt.
    return status === "error" && last?.error === ABORTED_ERROR ? "aborted" : status;
  }

  isConfigured(): boolean { return validateMirrorRoot(this.root).ok; }

  isRunning(): boolean { return this.running; }
  isConfirming(): boolean { return this.confirming; }

  /** Läuft ein Lauf, dem noch kein Abbruch gesagt wurde? */
  canCancel(): boolean { return this.running && this.abort !== null && !this.abort.signal.aborted; }

  lastRun(): RunInfo | null { return this.last; }

  /** Zahl der Dateien im gerätelokalen Manifest (was das Plugin gespiegelt hat). */
  mirroredFiles(): number { return this.device.manifestSize(); }

  onChange(cb: () => void): () => void {
    return this.changes.on(cb);
  }

  /** Host-Aktionen sind `void` (UI-STANDARD §4); die Arbeit steckt in `sync` und `executePlan`. */
  syncNow(): void {
    void this.sync();
  }

  runPlan(overwrite: ReadonlySet<string> | "all"): void {
    void this.executePlan(overwrite);
  }

  async sync(): Promise<void> {
    await this.perform("manual", (signal, onProgress) => this.runner.run("manual", signal, onProgress));
  }

  /** Alles neu prüfen: ein Name, der erst nach einem Lauf in die Tabelle kam, steht sonst weiter im Klartext in unveränderten Dateien. Ohne bereiten Pseudonymizer bleiben die Vermerke stehen. */
  async recheck(): Promise<void> {
    if (this.running || this.confirming) {
      new Notice(t("notice.alreadyRunning"));
      return;
    }
    if (!createProtector(this.app, this.plugin.manifest.id).ready()) {
      new Notice(t("notice.pseudonymizerNotReady"));
      return;
    }
    this.device.forgetChecks();
    await this.sync();
  }

  /** Führt den wartenden Plan nach ausdrücklicher Bestätigung aus. Überschrieben wird nur, was der Plan als überschreibbar
   *  führt (Konflikt ohne Grund) UND angekreuzt ist; was jemand sonst durchreicht, fällt hier heraus. */
  async executePlan(overwrite: ReadonlySet<string> | "all"): Promise<void> {
    const plan = this.runner.pending();
    if (plan === null || this.running || this.confirming) return;
    const allowed = new Set(plan.items.filter(isOverwritable).map((i) => i.path));
    const chosen: ReadonlySet<string> | "all" = overwrite === "all" ? "all" : new Set([...overwrite].filter((p) => allowed.has(p)));
    const count = chosen === "all" ? allowed.size : chosen.size;
    this.confirming = true;
    let ok: boolean;
    try {
      ok = await confirmRun(this.app, this.waitingReasons, plan, count);
    } finally {
      this.confirming = false;
    }
    if (!ok || this.unloaded) return;
    await this.perform("manual", (signal, onProgress) => this.runner.execute(chosen, signal, onProgress));
  }

  review(path: string): void {
    void this.reviewHeld(path);
  }

  /** „Prüfen“: genau diese Datei geht mit Prüffenster an den Pseudonymizer und wird nach der Entscheidung geschrieben. Sonst wird nichts geschrieben, angelegt oder gelöscht,
   *  und nur dieser Durchgang darf ein Fenster öffnen. */
  async reviewHeld(path: string): Promise<void> {
    if (this.unloaded) return;
    if (!Platform.isDesktopApp) {
      new Notice(t("notice.desktopOnly"));
      return;
    }
    if (this.running || this.confirming) {
      new Notice(t("notice.alreadyRunning"));
      return;
    }
    if (!createProtector(this.app, this.plugin.manifest.id).ready()) {
      new Notice(t("notice.pseudonymizerNotReady"));
      return;
    }
    if (this.runner.pending() !== null) {
      new Notice(t("notice.waiting"));
      return;
    }
    const controller = new AbortController();
    this.abort = controller;
    this.runSource = createFolderReadPort(this.root);
    this.running = true;
    this.progress = null;
    this.notify();
    try {
      await this.writeReviewed(path, controller.signal);
    } catch {
      if (!this.unloaded) new Notice(t(controller.signal.aborted ? "notice.cancelled" : "notice.failed"));
    } finally {
      this.runSource = null;
      this.running = false;
      this.abort = null;
      this.notify();
    }
  }

  /** Plant wie ein Lauf (nur lesend) und führt aus dem Plan allein den Eintrag von `path` aus. */
  private async writeReviewed(path: string, signal: AbortSignal): Promise<void> {
    const deps = this.deps;
    const settings = this.settings;
    const state = await deps.state.load();
    const check = validateMirrorRoot(state.root);
    // Geänderte Wurzel oder Einstellungen: erst ein Lauf, der nachfragt; die Liste der Wartenden stammt aus dem alten Stand.
    if (!check.ok || settings.pseudonymize === "off" || state.fingerprint !== mirrorFingerprint(settings, check.root)) {
      new Notice(t("notice.reviewStale"));
      return;
    }
    const rawBase = deps.vaultBasePath?.() ?? null;
    const resolved = deps.resolvePaths?.(check.root, rawBase) ?? { root: check.root, vaultBase: rawBase };
    const where = locatePath(resolved.root, resolved.vaultBase);
    if (where.kind === "same") return;
    const step = async (): Promise<void> => {
      await this.macrotask.pause();
      if (signal.aborted) throw new Error(ABORTED_ERROR);
    };
    const pacer = createCooperativeYield({ yieldToUi: step });
    const scan = await scanMirrorSource(deps.source, settings, async () => { await pacer.tick(); }, { skipPaths: where.kind === "below" ? [where.rel] : [] });
    const manifest = state.manifest ?? {};
    const plan = await buildMirrorPlan({
      scan, manifest, vault: deps.vault, readSource: deps.readSource,
      privacy: { mode: settings.pseudonymize, ready: true }, step: async () => { await pacer.tick(); },
    });
    const item = plan.items.find((i) => i.path === path && i.src !== undefined && (i.cls === "new" || i.cls === "changed" || i.cls === "vault-modified"));
    if (item === undefined || plan.sourceState !== "ok") {
      new Notice(t("notice.reviewGone"));
      return;
    }
    let wanted = true;
    const result = await applyMirrorPlan(
      { ...plan, items: [item], forget: [], skipped: { symlinks: 0, tooBig: 0, otherType: 0 }, ...(plan.privacy ? { privacy: { ...plan.privacy, unverifiable: 0, leftover: 0, plainOther: 0 } } : {}) },
      manifest,
      {
        vault: deps.vault, readSource: deps.readSource, yieldToUi: deps.yieldToUi, signal, onProgress: () => {},
        saveManifest: (m) => deps.state.save({ manifest: m }),
        protector: createProtector(this.app, this.plugin.manifest.id, {
          takeReview: (p) => {
            if (!wanted || p !== path) return false;
            wanted = false;
            return true;
          },
        }),
      },
      { overwrite: new Set(), saveEvery: 1 },
    );
    if (this.unloaded) return;
    if (result.counts.created + result.counts.updated > 0) {
      this.reviewed.add(path);
      new Notice(t("notice.done", 1, 0));
    } else if (result.held.length > 0) new Notice(tn("notice.held", 1));
    else new Notice(t("notice.failed"));
  }

  cancel(): void {
    this.abort?.abort();
  }

  openSettings(): void {
    openPluginSettings(this.app, this.plugin.manifest.id);
  }

  /** „Show sync plan“: öffnet die Seitenleiste, in der der wartende Plan steht. */
  private async showPlan(): Promise<void> {
    await activateView(this.app);
    if (this.runner.pending() === null) new Notice(t("notice.noPlan"));
  }

  /* ── Host des Einstellungs-Tabs ─────────────────────────── */

  /** Schreibt `data.json` nur, wenn sich der Inhalt geändert hat. */
  /** data.json kam von außen (Sync): derselbe Prüfweg wie beim Start; abhängige Zustände und der Einstellungs-Tab ziehen nach. */
  reloadSettings(data: Record<string, unknown>): void {
    // Neues Objekt, wie bei `updateSettings`: ein laufender Lauf behält den Stand, mit dem er begann.
    this.settings = loadSettings(data);
    this.savedJson = JSON.stringify(this.settings);
    this.notify();
    this.settingTab?.update();
  }

  async saveSettings(): Promise<void> {
    const json = JSON.stringify(this.settings);
    if (json === this.savedJson) return;
    await this.plugin.saveData(this.settings);
    this.savedJson = json;
    this.notify();
  }

  /** Eine Einstellung ändern heißt: speichern und den Fingerabdruck ändern. Einen Lauf löst es nie aus; der nächste Lauf
   *  fragt dann nach (Spec § 3 „Einstellungen ändern“). */
  async updateSettings(patch: Partial<DocsMirrorSettings>): Promise<void> {
    this.settings = { ...this.settings, ...patch };
    await this.saveSettings();
  }

  setRoot(raw: string): MirrorRootCheck {
    const check = validateMirrorRoot(raw);
    if (!check.ok) return check;
    this.device.setRoot(check.root);
    this.root = check.root;
    this.notify();
    return check;
  }

  /* ── Läufe ──────────────────────────────────────────────── */

  private async perform(mode: "manual" | "startup", start: (signal: AbortSignal, onProgress: Progress) => Promise<RunOutcome>): Promise<void> {
    if (this.unloaded) return;
    if (!Platform.isDesktopApp) {
      if (mode === "manual") new Notice(t("notice.desktopOnly"));
      return;
    }
    if (this.running) {
      if (mode === "manual") new Notice(t("notice.alreadyRunning"));
      return;
    }
    const controller = new AbortController();
    this.abort = controller;
    this.runSource = createFolderReadPort(this.root);
    this.running = true;
    this.progress = null;
    this.notify();
    try {
      const outcome = await start(controller.signal, (done, total, phase) => {
        this.progress = phase === undefined ? { done, total } : { done, total, phase };
        this.notify();
      });
      await this.settleOutcome(outcome, mode);
    } catch {
      if (!this.unloaded) new Notice(t("notice.failed"));
    } finally {
      this.runSource = null;
      this.running = false;
      this.abort = null;
      this.progress = null;
      this.notify();
    }
  }

  private async settleOutcome(outcome: RunOutcome, mode: "manual" | "startup"): Promise<void> {
    // Auch beim Entladen (der Abbruch kommt dann von `unload`): der Stand auf dem Gerät soll den Abbruch tragen.
    if (outcome.kind === "done" && outcome.aborted) {
      await this.reloadLast();
    }
    if (this.unloaded) return;
    const manual = mode === "manual";
    switch (outcome.kind) {
      case "busy":
        if (manual) new Notice(t("notice.alreadyRunning"));
        return;
      case "blocked":
        this.waitingReasons = [];
        await this.reloadLast();
        if (outcome.reason === "not-configured") {
          if (manual) new Notice(t("notice.blocked.not-configured"));
        } else if (outcome.reason === "vault-is-root") {
          new Notice(t("notice.blocked.vault-is-root"));
        } else {
          new Notice(t(outcome.reason === "source-unreachable" ? "notice.blocked.unreachable" : "notice.blocked.empty"));
        }
        return;
      case "waiting":
        this.waitingReasons = outcome.reasons;
        new Notice(t("notice.waiting"));
        return;
      case "done": {
        // Ein Abbruch beim erneuten Prüfen lässt den wartenden Plan stehen; seine Gründe gelten dann weiter.
        if (this.runner.pending() === null) this.waitingReasons = [];
        if (outcome.aborted) {
          // Ein Abbruch vor dem Scan speichert nichts: der Stand des Geräts gilt, nicht die leere Info des Runners.
          await this.reloadLast();
          new Notice(t("notice.cancelled"));
          return;
        }
        this.reviewed.clear();
        this.last = outcome.info;
        const c = outcome.info.counts;
        const stale = c.stale ? ` ${tn("notice.stale", c.stale)}` : "";
        if (outcome.stopped !== undefined) new Notice(`${this.stoppedText(outcome.stopped)}${stale}`);
        else if (!outcome.info.ok) new Notice(`${t(outcome.info.error === "notice.partial" ? "notice.partial" : "notice.failed")}${stale}`);
        else if (manual) {
          new Notice(`${t("notice.done", c.created + c.updated + c.overwritten, c.deleted)}${stale}`);
          const held = (c.waiting ?? 0) + (c.unverifiable ?? 0);
          if (held > 0) new Notice(tn("notice.held", held));
        }
        return;
      }
    }
  }

  /** Der Grund in den Worten des Kits, wo er das Plugin betrifft; nie eine Meldung aus dem Lauf. */
  private stoppedText(why: string): string {
    const reasons = resolvePseudonymizerCallStrings({ lang: getLang() === "de" ? "de" : "en" }).unavailable;
    const reason = why === "absent" || why === "not-set-up" || why === "locked" ? ` ${reasons[why]}` : "";
    return `${t("notice.pseudonymizerStopped")}${reason}`;
  }

  private async reloadLast(): Promise<void> {
    try {
      this.last = (await this.device.load()).last;
    } catch {
      // Der Stand bleibt, wie er war; die Ansicht zeigt dann den letzten bekannten.
    }
  }

  private notify(): void {
    this.changes.emit();
  }

  private warnLarge(bytes: number): void {
    if (this.warnedLarge) return;
    this.warnedLarge = true;
    new Notice(t("notice.largeManifest", formatBytes(bytes, { decimalSeparator: getLang() === "de" ? "," : "." })));
  }
}
