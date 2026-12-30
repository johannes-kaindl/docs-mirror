// vendored from obsidian-kit@0.173.0, src/apps/docs-mirror/obsidian/confirm-run.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { ConfirmReason, Plan, PlanClass } from "../core/types";
import type { App } from "obsidian";
import { t, tn } from "../strings";
import { getLang } from "../../../kit/i18n";
import { formatBytes } from "../../../kit/format-bytes";
import { guardTexts, privacyNotes } from "../core/view-model";
import { confirmAction } from "../../../kit-obsidian/confirm";
import { pseudonymizerWaits } from "./protect";

/** Klassen, die die Bestätigung mit Zahl nennt (ohne Nullzeilen); unverändert und nur im Vault ändern nichts. */
const COUNTED: PlanClass[] = ["new", "changed", "delete", "vault-modified", "conflict"];

/** Die Bestätigung vor einem Lauf, der es braucht: die Gründe als Sätze, die Zahlen, die Zahl der Dateien, die der
 *  Mensch zum Überschreiben angekreuzt hat. `true` nur auf ausdrücklichen Klick; Esc und Schließen sind `false`. */
export function confirmRun(app: App, reasons: ConfirmReason[], plan: Plan, overwriteCount = 0): Promise<boolean> {
  const message = [...guardTexts(reasons)];
  for (const cls of COUNTED) if (plan.counts[cls] > 0) message.push(tn(`plan.${cls}`, plan.counts[cls]));
  const sep = getLang() === "de" ? "," : ".";
  message.push(t("plan.mirrorSize", formatBytes(plan.mirrorBytes, { decimalSeparator: sep })));
  message.push(...privacyNotes(plan, pseudonymizerWaits(app)));
  if (overwriteCount > 0) message.push(tn("confirm.overwrite", overwriteCount));
  return confirmAction(app, {
    title: t("confirm.title"),
    message,
    confirmLabel: t("view.runPlan"),
    cancelLabel: t("view.cancel"),
    // Löschen und Überschreiben sind die Wirkungen, die man nicht zurückholt: dann der destruktive Knopf. Eine im Vault
    // veränderte Datei ersetzt der Lauf mit der Quellversion, auch das holt man nicht zurück.
    warning: plan.counts.delete > 0 || plan.counts["vault-modified"] > 0 || overwriteCount > 0,
  });
}
