// vendored from obsidian-kit@0.168.0, src/apps/docs-mirror/core/types.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Die Namen des Docs-Mirror-Kerns: Aliase auf die Spiegel-Bausteine von code-kit (`mirror-*`), mit den Typen des Plugins `pseudonymizer` für Stop und Place.
 *  Hier liegt keine Logik; sie wohnt im Baustein (Quelle: `apps/docs-mirror/core/*`, Welle 48). */
import type { HeldPlace } from "../../../kit/held-places";
import type { PseudonymizeMode } from "../../../kit/pseudonymize-mode";
import type { PseudonymizeBatchStopReason } from "../../../kit-obsidian/pseudonymizer-batch";
import type {
  MirrorApplyIo, MirrorHoldReason, MirrorApplyOptions, MirrorHeldFile, MirrorProtected, MirrorProtector,
} from "../../../kit/mirror-apply";
import type { MirrorCheckLevel, MirrorManifest, MirrorManifestEntry } from "../../../kit/mirror-manifest";
import type { MirrorConfirmReason, MirrorPlan, MirrorPlanClass, MirrorPlanItem, MirrorPlanPrivacy, MirrorVaultPort } from "../../../kit/mirror-plan";
import type {
  MirrorDeviceState, MirrorProgress, MirrorRunInfo, MirrorRunner, MirrorRunnerDeps, MirrorRunOutcome, MirrorRunStatus,
} from "../../../kit/mirror-run";
import type { MirrorScanResult, MirrorSourceEntry, MirrorSourceFile, MirrorSourcePort } from "../../../kit/mirror-scan";

export type Manifest = MirrorManifest;
export type ManifestEntry = MirrorManifestEntry;
export type Plan = MirrorPlan;
export type PlanClass = MirrorPlanClass;
export type PlanItem = MirrorPlanItem;
export type PlanPrivacy = MirrorPlanPrivacy;
export type VaultPort = MirrorVaultPort;
export type ConfirmReason = MirrorConfirmReason;
export type ScanResult = MirrorScanResult;
export type SourceEntry = MirrorSourceEntry;
export type SourceFile = MirrorSourceFile;
export type SourcePort = MirrorSourcePort;
export type RunInfo = MirrorRunInfo;
/** Der Zustand des Bausteins plus `aborted`: der letzte Lauf wurde beim Schreiben abgebrochen (der nächste holt nach). */
export type RunStatus = MirrorRunStatus | "aborted";
/** Fehlerschlüssel eines beim Schreiben abgebrochenen Laufs (setzt der Baustein). */
export const ABORTED_ERROR = "notice.aborted";
export type Progress = MirrorProgress;
export type DeviceState = MirrorDeviceState;

export type Protected = MirrorProtected<PseudonymizeBatchStopReason, HeldPlace>;
export type Protector = MirrorProtector<PseudonymizeBatchStopReason, HeldPlace>;
export type HeldFile = MirrorHeldFile<PseudonymizeBatchStopReason, HeldPlace>;
export type ApplyIo = MirrorApplyIo<PseudonymizeBatchStopReason, HeldPlace>;
export type ApplyOptions = MirrorApplyOptions;
export type Runner = MirrorRunner<PseudonymizeBatchStopReason, HeldPlace>;
export type RunnerDeps = MirrorRunnerDeps<PseudonymizeBatchStopReason, HeldPlace>;
export type RunOutcome = MirrorRunOutcome<PseudonymizeBatchStopReason>;

export type { HeldPlace, PseudonymizeMode };
export type HoldReason = MirrorHoldReason;
export type CheckLevel = MirrorCheckLevel;
