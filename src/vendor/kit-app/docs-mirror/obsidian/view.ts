// vendored from obsidian-kit@0.173.0, src/apps/docs-mirror/obsidian/view.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { ItemView, type App, type WorkspaceLeaf } from "obsidian";
import { t } from "../strings";
import type { ViewModel } from "../core/view-model";
import { planCardGroups, renderPlan, type OverwriteSelection } from "./plan-view";
import { keepPlanCardFocus, prunePlanCardSelection, renderPlanCard, type PlanCardGroup, type PlanCardRow } from "../../../kit-obsidian/plan-card";
import { openSidebarView } from "../../../kit-obsidian/sidebar-view";
import { buildStatus, paintStatus, type StatusParts } from "../../../kit-obsidian/status-indicator";

/** Der EINE Ansichtstyp des Plugins (UI-STANDARD §1). */
export const VIEW_TYPE_DOCS_MIRROR = "docs-mirror-view";

/** Schmaler Host-Vertrag (UI-STANDARD §4): lesende Getter und `void`-Aktionen, kein Rückkanal. Die Ansicht kennt weder
 *  Plugin noch Runner. */
export interface DocsMirrorHost {
  viewModel(): ViewModel;
  syncNow(): void;
  /** `"all"`: jeder überschreibbare Konflikt; sonst genau die angekreuzten Pfade. */
  runPlan(overwrite: ReadonlySet<string> | "all"): void;
  cancel(): void;
  openSettings(): void;
  /** Prüffenster für eine wartende Datei öffnen und sie danach schreiben. */
  review(path: string): void;
  /** Neue Befehle in diesen wartenden Dateien freigeben und die Dateien schreiben. */
  approve(paths: readonly string[]): void;
  /** Meldet sich an; der Rückgabewert meldet wieder ab. */
  onChange(cb: () => void): () => void;
}

/** Seitenleisten-Ansicht: Aktionszeile und Statuszeile bleiben stehen, nur der Körper wird bei jedem Rendern neu
 *  gebaut (Aufbau nach `KuroSidebarView`). Die Entscheidungen kommen fertig aus dem ViewModel. */
export class DocsMirrorView extends ItemView {
  private vm: ViewModel | null = null;
  private primaryBtn: HTMLButtonElement | null = null;
  private secondaryBtn: HTMLButtonElement | null = null;
  private status: StatusParts | null = null;
  private bodyEl: HTMLElement | null = null;
  private unsubscribe: (() => void) | null = null;
  private readonly openState = new Map<string, boolean>();
  private readonly overwrite: OverwriteSelection = { all: false, keys: new Set() };

  constructor(leaf: WorkspaceLeaf, private readonly host: DocsMirrorHost) {
    super(leaf);
  }

  getViewType(): string { return VIEW_TYPE_DOCS_MIRROR; }
  getDisplayText(): string { return t("view.title"); }
  getIcon(): string { return "folder-sync"; }

  onOpen(): Promise<void> {
    this.contentEl.empty();
    const root = this.contentEl.createDiv({ cls: "dmr-view" });

    // Aktionszeile: nie vom Inhalt verdeckt (Körper scrollt darunter, nicht darüber).
    const actions = root.createDiv({ cls: "dmr-actions" });
    this.primaryBtn = actions.createEl("button", { cls: "dmr-primary" });
    this.primaryBtn.addEventListener("click", () => { this.onPrimary(); });
    this.secondaryBtn = actions.createEl("button", { cls: "dmr-secondary" });
    this.secondaryBtn.addEventListener("click", () => { this.host.syncNow(); });

    this.status = buildStatus(root, "dmr-status");
    this.status.statusEl.setAttribute("role", "status");
    this.bodyEl = root.createDiv({ cls: "dmr-body" });

    this.unsubscribe = this.host.onChange(() => { this.render(); });
    this.render();
    return Promise.resolve();
  }

  onClose(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.contentEl.empty();
    this.primaryBtn = this.secondaryBtn = this.bodyEl = null;
    this.status = null;
    return Promise.resolve();
  }

  /** Zeichnet aus dem ViewModel neu: Aktionszeile und Status werden an Ort und Stelle nachgezogen, der Körper ist neu. */
  render(): void {
    if (!this.primaryBtn || !this.secondaryBtn || !this.status || !this.bodyEl) return;
    const vm = this.host.viewModel();
    this.vm = vm;
    if (!vm.hasPlan) this.resetOverwrite();
    else prunePlanCardSelection(this.overwrite, planCardGroups(vm.groups));

    this.primaryBtn.setText(vm.primaryLabel);
    this.primaryBtn.toggleClass("mod-warning", vm.primary === "cancel");
    this.primaryBtn.toggleClass("mod-cta", vm.primary !== "cancel");
    this.secondaryBtn.setText(t("view.syncNow"));
    this.secondaryBtn.toggleClass("dmr-hidden", vm.secondary === null);

    // Kit-Baustein Status-Indikator (UI-STANDARD §8): Symbol, Text, Klasse und aria-label; das Symbol bleibt bei gleicher Phase stehen, damit der Dreher beim Fortschritt weiterläuft.
    paintStatus(this.status, vm.statusPhase, vm.progressText === null ? vm.statusText : `${vm.statusText} · ${vm.progressText}`);

    // Der Neuaufbau zerstört das fokussierte Element: die Plan-Karte gibt den Fokus an dasselbe Bedienelement zurück, nur wenn er vorher in ihr lag.
    const body = this.bodyEl;
    keepPlanCardFocus(body, () => {
      body.empty();
      this.renderBody(body, vm);
    });
  }

  private onPrimary(): void {
    switch (this.vm?.primary) {
      case "sync": this.host.syncNow(); break;
      case "cancel": this.host.cancel(); break;
      case "settings": this.host.openSettings(); break;
      case "execute": this.host.runPlan(this.overwrite.all ? "all" : new Set(this.overwrite.keys)); break;
      default: break;
    }
  }

  private resetOverwrite(): void {
    this.overwrite.all = false;
    this.overwrite.keys.clear();
    // Nur die Gruppen des Plans fallen mit ihm; die Liste „Nicht geschrieben“ steht auch ohne Plan und bleibt, wie der Mensch sie geklappt hat.
    for (const id of this.openState.keys()) if (!id.startsWith("held-")) this.openState.delete(id);
  }

  private renderBody(body: HTMLElement, vm: ViewModel): void {
    if (vm.status === "not-configured") {
      // Genau ein Weg weiter: der Primärknopf der Aktionszeile öffnet die Einstellungen.
      const empty = body.createDiv({ cls: "dmr-empty" });
      empty.createEl("h3", { cls: "dmr-empty-heading", text: t("view.notConfigured") });
      empty.createDiv({ cls: "dmr-empty-desc", text: t("view.notConfiguredDesc") });
      return;
    }
    if (vm.patternNote !== null) paintStatus(buildStatus(body.createDiv({ cls: "dmr-card" })), "warning", vm.patternNote);
    if (vm.hasPlan) renderPlan(body, vm, this.overwrite, this.openState);
    if (vm.showResult) this.renderResult(body, vm);
    if (vm.held.length > 0) {
      renderPlanCard(body, {
        heading: t("view.heldHeading"),
        notes: vm.heldNotes,
        groups: vm.held.map((g) => this.heldGroup(g)),
      }, { openState: this.openState });
    }
  }

  /** Eine Gruppe der Liste „Nicht geschrieben“: „Prüfen“ je Datei beim Pseudonymizer, „Freigeben“ je Datei und je Quellordner bei neuen Befehlen. */
  private heldGroup(g: ViewModel["held"][number]): PlanCardGroup {
    const rowAction = (p: string): PlanCardRow["action"] => {
      if (g.id === "waiting") return { label: t("held.review"), ariaLabel: t("held.reviewAria", p), run: () => { this.host.review(p); } };
      if (g.id === "commands") return { label: t("held.approve"), ariaLabel: t("held.approveAria", p), run: () => { this.host.approve([p]); } };
      return undefined;
    };
    const all = g.all;
    return {
      id: g.folder === undefined ? `held-${g.id}` : `held-${g.id}:${g.folder}`,
      label: g.label,
      hint: g.hint ?? null,
      more: g.more,
      ...(all === undefined ? {} : { action: { label: t("held.approveAll"), ariaLabel: t("held.approveAllAria", g.folder ?? ""), run: () => { this.host.approve(all); } } }),
      rows: g.paths.map((p) => ({ key: p, label: p, note: g.notes?.[p] ?? null, action: rowAction(p) })),
    };
  }

  private renderResult(body: HTMLElement, vm: ViewModel): void {
    const card = body.createDiv({ cls: "dmr-card dmr-result" });
    // Beschriftung und Zeitangabe stehen in getrennten Knoten: die Zeitangabe bricht nur als Ganzes in die nächste Zeile.
    const heading = card.createEl("h3", { cls: "dmr-card-heading" });
    heading.createSpan({ cls: "dmr-last-label", text: `${vm.lastRunLabel ?? ""}: ` });
    heading.createSpan({ cls: "dmr-last-time", text: vm.lastRunTime ?? "" });
    if (vm.lastError !== null) card.createDiv({ cls: "dmr-error", text: vm.lastError });
    const list = card.createDiv({ cls: "dmr-counters" });
    for (const row of vm.counterRows) {
      const el = list.createDiv({ cls: "dmr-counter" });
      el.createSpan({ cls: "dmr-counter-label", text: row.label });
      el.createSpan({ cls: "dmr-counter-value", text: String(row.value) });
    }
  }
}

/** Öffnet die Ansicht und macht sie SICHTBAR. `revealLeaf` ist kein Beiwerk: ohne den Aufruf entsteht die Ansicht bei
 *  eingeklappter Seitenleiste mit 0×0 Pixeln, der Befehl meldet Erfolg, und der Klick tut sichtbar nichts. */
export async function activateView(app: App): Promise<void> {
  await openSidebarView(app.workspace, VIEW_TYPE_DOCS_MIRROR);
}
