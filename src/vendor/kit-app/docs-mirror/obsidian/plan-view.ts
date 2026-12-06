// vendored from obsidian-kit@0.135.0, src/apps/docs-mirror/obsidian/plan-view.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { tn, t } from "../strings";
import type { ViewGroup, ViewModel } from "../core/view-model";
import { renderPlanCard, type PlanCardGroup, type PlanCardModel, type PlanCardSelection } from "../../../kit-obsidian/plan-card";

/** Welche Konflikte der Mensch zum Überschreiben angekreuzt hat (Schlüssel sind die Pfade). */
export type OverwriteSelection = PlanCardSelection;

/** Die Gruppen des ViewModels in der Form der Plan-Karte; Zeilenschlüssel ist der Pfad. */
export function planCardGroups(groups: readonly ViewGroup[]): PlanCardGroup[] {
  return groups.map((g) => ({
    id: g.cls,
    label: g.label,
    open: g.open,
    separate: g.separate,
    hint: g.hint,
    more: g.more,
    rows: g.rows.map((r) => ({ key: r.path, label: r.path, note: r.note, overwritable: r.overwritable })),
  }));
}

function planCardModel(vm: ViewModel): PlanCardModel {
  return {
    heading: t("view.planHeading"),
    reasons: vm.reasons,
    notes: vm.notes,
    unchanged: { count: vm.unchanged, text: (n) => tn("plan.unchanged", n) },
    groups: planCardGroups(vm.groups),
  };
}

/** Die Plan-Karte des Kits (`obsidian/plan-card`) mit den Texten von Docs Mirror. Die Funktion entscheidet nichts: alles Sichtbare kommt fertig aus dem ViewModel,
 *  die Kappung der Pfade (`MAX_PATHS_PER_GROUP`) auch. */
export function renderPlan(parent: HTMLElement, vm: ViewModel, sel: OverwriteSelection, openState: Map<string, boolean> = new Map()): void {
  renderPlanCard(parent, planCardModel(vm), {
    openState,
    overwrite: { selection: sel, allLabel: t("view.overwriteAll"), noneLabel: t("view.overwriteNone"), boxLabel: (path) => `${t("view.overwrite")}: ${path}` },
  });
}
