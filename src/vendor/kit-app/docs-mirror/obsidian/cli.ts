// vendored from obsidian-kit@0.173.0, src/apps/docs-mirror/obsidian/cli.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Die Befehle von Docs Mirror am Obsidian-CLI (Vertrag: code-kit `cli-contract`, Anmeldung: obsidian-kit `cli-actions`). Jede Aktion übersetzt nur: Plan,
 *  Zustand, Lauf und Abbruch sind dieselben Funktionen des Controllers, die Seitenleiste und ihre Knöpfe rufen. Die Texte sind Englisch und laufen nicht über die
 *  Sprachtexte des Plugins. `sync` startet den Lauf und antwortet sofort (`started`, der Vertrag der Läufe, die einen Aufruf überdauern: der Scan einer beliebig
 *  großen Quelle hat keine gemessene Dauer); ein Lauf, der eine Bestätigung braucht, schreibt nichts und lässt den Plan warten. Das Anwenden eines wartenden Plans
 *  bleibt in der Seitenleiste. */
import { ABORTED_ERROR, type ConfirmReason, type PlanClass, type PlanItem, type RunInfo } from "../core/types";
import type { Plugin } from "obsidian";
import { registerCliActions, type CliAction, type CliCall, type CliRegistration } from "../../../kit-obsidian/cli-actions";
import { CliActionError, cliLimit, cliShown, cliStateText, type CliOutcome } from "../../../kit/cli-contract";
import { GROUP_ORDER, isOverwritable } from "../core/view-model";
import { utcIso } from "../../../kit/local-stamp";
import type { DocsMirrorController } from "./controller";

const LIMIT = cliLimit("paths per group", { fallback: 50 });

const REASONS: Record<ConfirmReason, string> = {
  "first-run": "this is the first run on this device",
  threshold: "many files would be deleted",
  "settings-changed": "the settings or the source folder changed since the last run",
  "total-size": "the mirror would exceed the total size limit",
  conflicts: "there are conflicts",
};

const NOTES: Record<NonNullable<PlanItem["reason"]>, string> = {
  "vault-missing": "missing in the vault",
  "type-change": "a folder lies at the target path",
  "case-collision": "another name differs only in case or Unicode form",
  unreadable: "cannot be read",
  "orphan-modified": "gone in the source but changed in the vault, kept",
  recheck: "mirrored earlier without pseudonymization, written again",
};

const noteOf = (it: PlanItem): string | undefined => {
  if (it.reason !== undefined) return NOTES[it.reason];
  return it.cls === "conflict" ? "a file the plugin did not write lies at the target path" : undefined;
};

const idle = (host: DocsMirrorController): string => {
  if (host.isRunning()) return "A sync run is under way; no plan is waiting for confirmation.";
  if (!host.isConfigured()) return "No sync plan is waiting for confirmation: this device has no source folder yet; set it in the settings of the plugin.";
  return "No sync plan is waiting for confirmation.";
};

function readPlan(host: DocsMirrorController, call: CliCall): CliOutcome {
  const limit = LIMIT.read(call.values);
  const pending = host.waitingPlan();
  if (pending === null) {
    return { summary: idle(host), effect: "none", data: { waiting: false, state: host.status(), reasons: [], groups: [] } };
  }
  const { plan, reasons } = pending;
  // „Verlangt“: ein Quellpfad kann einen Namen tragen, und die Ausgabe landet in Terminals und Protokollen. Dann nur Zahlen.
  const hidePaths = plan.privacy?.mode === "required";
  const groups = GROUP_ORDER.flatMap((cls: PlanClass) => {
    const all = plan.items.filter((i) => i.cls === cls);
    if (all.length === 0) return [];
    const cut = cliShown(all, limit);
    const items = (hidePaths ? [] : cut.shown).map((i) => {
      const note = noteOf(i);
      return { path: i.path, ...(i.reason === undefined ? {} : { reason: i.reason }), ...(note === undefined ? {} : { note }), overwritable: isOverwritable(i) };
    });
    return [{ class: cls, total: all.length, truncated: !hidePaths && cut.truncated, more: hidePaths ? [] : cut.more, items }];
  });
  const counted = groups.map((g) => `${g.total} ${g.class}`);
  if (plan.counts.unchanged > 0) counted.push(`${plan.counts.unchanged} unchanged`);
  return {
    summary: `A sync plan is waiting for confirmation (${reasons.join(", ")}): ${counted.join(", ")}. Run it in the sidebar of the plugin.`,
    effect: "none",
    details: [
      ...reasons.map((r) => `reason ${r}: ${REASONS[r]}`),
      ...groups.flatMap((g) => [
        ...g.items.map((i) => `${g.class}: ${i.path}${"note" in i ? ` (${i.note})` : ""}`),
        ...g.more.map((line) => `${g.class}: ${line}`),
      ]),
      ...(hidePaths ? ["paths are not listed while pseudonymization is required; the sidebar of the plugin shows them"] : []),
      ...(plan.privacy && plan.privacy.unverifiable > 0 ? [`${plan.privacy.unverifiable} source files are not Markdown and are not mirrored (not checkable)`] : []),
      ...(plan.unchecked > 0 ? [`${plan.unchecked} mirrored files lie under an unreadable source folder and were not checked`] : []),
    ],
    data: {
      waiting: true, state: host.status(), reasons, counts: plan.counts, groups: groups.map(({ more: _more, ...g }) => g),
      mirror_bytes: plan.mirrorBytes, write_bytes: plan.totalBytes, skipped: plan.skipped, unchecked: plan.unchecked,
      ...(plan.privacy ? { pseudonymize: plan.privacy.mode, pseudonymizer_ready: plan.privacy.ready, unverifiable: plan.privacy.unverifiable } : {}),
    },
  };
}

/** Probelauf und Lauf berichten gleich; nur der Lauf ruft den Abbruch. */
function cancel(host: DocsMirrorController, apply: boolean): CliOutcome {
  if (!host.canCancel()) {
    const summary = host.isRunning() ? "The running sync was already told to stop." : "No sync run is under way.";
    return { summary, effect: "unchanged", data: { running: host.isRunning() } };
  }
  if (apply) host.cancel();
  return {
    summary: apply ? "Told the running sync to stop: the file it is writing is finished, no further file is started." : "Would tell the running sync to stop.",
    effect: "changed",
    data: { running: true },
  };
}

const syncRefusal = (host: DocsMirrorController): CliActionError | null => {
  if (host.isRunning() || host.isConfirming()) return new CliActionError("refused", "a sync run is already under way or waits for your confirmation", "Read its state with the status command, or stop it with cancel.");
  if (!host.isConfigured()) return new CliActionError("refused", "this device has no source folder yet", "Set the source folder in the settings of the plugin.");
  return null;
};

function sync(host: DocsMirrorController, apply: boolean): CliOutcome {
  const refusal = syncRefusal(host);
  if (refusal !== null) throw refusal;
  if (apply) host.syncNow();
  return {
    summary: `${apply ? "Started" : "Would start"} a sync run: it scans the source folder, compares it with the vault and writes the difference. `
      + "A run that needs a confirmation (first run, many deletions, changed settings, conflicts, total size) writes nothing and leaves the plan waiting.",
    effect: "started",
    details: ["Follow it with the status command (running, plan_waiting, last_sync); read a waiting plan with plan; run it in the sidebar of the plugin."],
    data: {},
  };
}

export function docsMirrorCliActions(host: DocsMirrorController): CliAction[] {
  return [
    {
      name: "sync",
      description: "Start a sync run like the Sync now button: scan the source folder, compare it with the vault, write what is new or changed and delete what the plugin mirrored earlier and the source no longer has. "
        + "Answers as soon as the run has started; the status command shows running, plan_waiting and last_sync. A run that needs a confirmation writes nothing: the plan waits, read it with plan and run it in the sidebar of the plugin. "
        + "A Markdown file that brings a new command like <% … %> is not written until you approve it in the sidebar (unless the settings say to always copy such files). "
        + "Refused while a run is under way and on a device without a source folder. Needs the switch delete, because the run can delete mirrored copies the source no longer has.",
      writes: true,
      dryRun: true,
      stateOnly: true,
      confirm: "delete",
      writesTo: { description: "The vault itself: the mirrored folders below its root; only files the plugin wrote earlier are ever deleted.", state: "mirror_target" },
      runs: { state: "running", cancel: "cancel", last: "last_sync" },
      preview: () => sync(host, false),
      run: () => sync(host, true),
    },
    {
      name: "plan",
      description: "Read the sync plan that waits for confirmation, as the run that stopped computed it: the reasons and, per group, the paths relative to the source folder. Only reads; running the plan stays in the sidebar of the plugin.",
      writes: false,
      params: [LIMIT.param],
      run: (call) => readPlan(host, call),
    },
    {
      name: "cancel",
      description: "Tell the running sync to stop, like the Cancel button: the file it is writing is finished and no further file is started. Writes no vault file itself.",
      writes: true,
      dryRun: true,
      stateOnly: true,
      preview: () => cancel(host, false),
      run: () => cancel(host, true),
    },
  ];
}

/** Wie der letzte Lauf endete, in den Worten des Vertrags (`CLI_RUN_OUTCOMES`). */
function lastSync(last: RunInfo | null): "ok" | "incomplete" | "failed" | "cancelled" | "never" {
  if (last === null) return "never";
  if (last.ok) return "ok";
  if (last.error === ABORTED_ERROR) return "cancelled";
  return last.error === "notice.partial" || last.error === "notice.pseudonymizerStopped" ? "incomplete" : "failed";
}

/** Was der Statusbefehl zeigt: Zustand, Zähler und ausgewählte Einstellungen. Der Quellordner selbst bleibt ungenannt. */
export function docsMirrorCliState(host: DocsMirrorController): Record<string, unknown> {
  const s = host.settings;
  const last = host.lastRun();
  const pending = host.waitingPlan();
  return {
    state: host.status(),
    mirror_target: "vault",
    last_sync: lastSync(last),
    configured: host.isConfigured(),
    running: host.isRunning(),
    plan_waiting: pending !== null,
    waiting_reasons: pending === null || pending.reasons.length === 0 ? "none" : pending.reasons.join(", "),
    mirrored_files: host.mirroredFiles(),
    last_run: (last === null ? null : utcIso(last.at)) ?? "never",
    ...(last === null ? {} : {
      last_run_ok: last.ok,
      last_created: last.counts.created,
      last_updated: last.counts.updated,
      last_unchanged: last.counts.unchanged,
      last_deleted: last.counts.deleted,
      last_overwritten: last.counts.overwritten,
      last_skipped: last.counts.skipped,
      last_errors: last.counts.errors,
      ...(last.counts.waiting === undefined ? {} : { last_waiting: last.counts.waiting }),
      ...(last.counts.unverifiable === undefined ? {} : { last_unverifiable: last.counts.unverifiable }),
      ...(last.counts.unavailable === undefined ? {} : { last_unavailable: last.counts.unavailable }),
      ...(last.counts.attachments === undefined ? {} : { last_attachments: last.counts.attachments }),
      ...(last.counts.stale === undefined ? {} : { last_stale: last.counts.stale }),
      ...(last.counts.plain === undefined ? {} : { last_plain: last.counts.plain }),
      ...(last.counts.commands === undefined ? {} : { last_commands: last.counts.commands }),
    }),
    sync_on_start: s.syncOnStart,
    copy_commands: s.copyCommands,
    pseudonymize: s.pseudonymize,
    folder_patterns: cliStateText(s.patterns.join(", ")),
    file_types: cliStateText(s.extensions.join(", ")),
    include_dot_folders: s.includeDotFolders,
    max_file_bytes: s.maxFileBytes,
    max_total_bytes: s.maxTotalBytes,
    delete_threshold_files: s.deleteThresholdFiles,
    delete_threshold_percent: s.deleteThresholdPercent,
  };
}

export function registerDocsMirrorCli(plugin: Plugin, host: DocsMirrorController): CliRegistration {
  return registerCliActions(plugin, docsMirrorCliActions(host), { state: () => docsMirrorCliState(host) });
}
