// vendored from obsidian-kit@0.151.0, src/apps/docs-mirror/core/protect.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Der Vertrag zwischen Lauf und Pseudonymisierung (nur Typen). Der Kern kennt weder Obsidian noch das Plugin `pseudonymizer`; die Umsetzung liegt in `../obsidian/protect.ts`.
 *  Die Regel dahinter: Was in „Verlangt“ nicht sicher geprüft ist, wird nicht geschrieben (`hold`, `stop`), und kein Ergebnis trägt Text oder Meldungen aus dem Dokument. */
import type { PseudonymizeMode } from "../../../kit-obsidian/pseudonymizer-call";
import type { PseudonymizeBatchStopReason } from "../../../kit-obsidian/pseudonymizer-batch";

export type { PseudonymizeMode };

/** Wie weit eine geschriebene Datei durch den Pseudonymizer ging. `full`: Text, Text-Eigenschaften und Pfad sind geprüft. `partial`: nur in „Wenn verfügbar“, ein Teil blieb ungeprüft
 *  (eine nicht flache Eigenschaft, ein Name im Pfad). Fehlt die Angabe, ging die Datei nie durch den Pseudonymizer. */
export type CheckLevel = "full" | "partial";

/** Warum eine Datei nicht geschrieben wurde. `waiting`: der Pseudonymizer will erst prüfen lassen. `unverifiable`: nicht vollständig prüfbar. `unavailable`: er fehlt, ist gesperrt oder nicht bereit. */
export type HoldReason = "waiting" | "unverifiable" | "unavailable";

/** Die Art einer Stelle, an der nichts ersetzt wird und doch ein bekannter Wert oder offener Fund steht. Nie ein Wert. `outside`: die Art ließ sich nicht sicher bestimmen. */
export type HeldPlace = "property-name" | "comment" | "code" | "link" | "tag" | "outside";

export type Protected =
  /** `checked: null` = Klartext (nur in „Wenn verfügbar“). */
  | { kind: "write"; bytes: Uint8Array; checked: CheckLevel | null }
  | { kind: "hold"; why: HoldReason; places?: HeldPlace[] }
  | { kind: "error" }
  /** Gilt für jede weitere Datei des Laufs. */
  | { kind: "stop"; why: PseudonymizeBatchStopReason };

export interface Protector {
  /** Ist der Pseudonymizer jetzt bereit? Entscheidet, ob „Wenn verfügbar“ bisher ungeprüfte Dateien neu anfasst. Wirft nie. */
  ready(): boolean;
  /** Eine Markdown-Datei: `path` ist relativ zum Zielordner, `bytes` die Quelle. Nur in „Wenn verfügbar“ und „Verlangt“ gerufen. Wirft nie. */
  protect(mode: Exclude<PseudonymizeMode, "off">, path: string, bytes: Uint8Array, signal: AbortSignal): Promise<Protected>;
}
