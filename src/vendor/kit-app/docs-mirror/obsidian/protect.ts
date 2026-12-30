// vendored from obsidian-kit@0.173.0, src/apps/docs-mirror/obsidian/protect.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Die Pseudonymisierung einer Markdown-Datei auf dem Weg in den Vault: Kit-Stapel (`pseudonymizeBatch`, mit Fenster nur, wenn der Nutzer in der Seitenleiste „Prüfen“ wählt) gegen das Plugin `pseudonymizer` IM ZIEL-VAULT, mit dessen Tabelle.
 *
 *  Gesendet werden der Zielpfad (je Segment ein Teil der Art `filename`), die Text-Eigenschaften und der Text (`splitNote` der App `pseudonymizer`: derselbe Weg wie „Diese Notiz pseudonymisieren“;
 *  ein Block als Ganzes wäre für die Engine geschützt). Umbenannt wird nicht: Ein Name im Pfad heißt in „Verlangt“ „nicht prüfbar“, in „Wenn verfügbar“ bleibt der Pfad und die Datei gilt nur
 *  als teilweise geprüft. Code, Link-Ziele, URLs, Tags und Kommentare ersetzt die Engine nie, und Eigenschaftsnamen gehen nicht an sie. Darum geht das fertige Ergebnis ein zweites Mal als EIN Teil der Art
 *  `filename` an sie (ohne geschützte Bereiche, Platzhalter zählen nicht): würde sie etwas ändern oder meldet sie einen offenen Fund, wird die Datei in „Verlangt“ nicht geschrieben, in
 *  „Wenn verfügbar“ gilt sie als teilweise geprüft. */
import type { Protected, Protector } from "../core/types";
import { parseYaml, type App } from "obsidian";
import { checkPart, locateHeldPlaces, type HeldPlace } from "../../../kit/held-places";
import { frontmatterCovered, rewriteNote, splitNote } from "../../../kit/note-parts";
import { pseudonymizeBatch, pseudonymizePort } from "../../../kit-obsidian/pseudonymizer-batch";
import type { PseudonymizeMode, PseudonymizeOutcome } from "../../../kit-obsidian/pseudonymizer-call";
import type { PseudonymizeBatchStopReason } from "../../../kit-obsidian/pseudonymizer-batch";
import { readPseudonymizerApi } from "../../../kit-obsidian/capability-apis";
import { pluginWaits } from "../../../kit-obsidian/plugin-api";
import { strictText } from "../../../kit-obsidian/file-snapshot";
import { PSEUDONYMIZER_PLUGIN_ID, type TransformPart } from "../../../kit/pseudonymizer-source";
import { sha256HexUtf8 } from "../../../kit/sha256";
import { getLang } from "../../../kit/i18n";

const BOM = "﻿";
const PATH_PART = "path:";
const BODY_PART = "text";
const CHECK_PART = "check";

const unchanged = (outcome: PseudonymizeOutcome, part: TransformPart): boolean =>
  outcome.kind === "pseudonymized" && outcome.result.parts.find((p) => p.id === part.id)?.value === part.value;

/** Der Pseudonymizer ist eingeschaltet, kann aber seine Einstellungen nicht lesen. Seine Schnittstelle meldet dann „bereit“ und lehnt jede Anfrage ab, damit niemand auf Klartext ausweicht. */
export const pseudonymizerWaits = (app: App): boolean => pluginWaits(app, PSEUDONYMIZER_PLUGIN_ID);

export interface ProtectorOptions {
  /** Nur für Tests; Vorgabe Obsidians `parseYaml`. */
  parseYaml?: (yaml: string) => unknown;
  /** `true`, wenn der Nutzer für diese Datei das Prüffenster verlangt hat; gefragt wird einmal je Durchgang, die Antwort verbraucht den Wunsch. Fehlt es, öffnet sich nie eines. */
  takeReview?: (path: string) => boolean;
}

export function createProtector(app: App, caller: string, options: ProtectorOptions = {}): Protector {
  const yaml = options.parseYaml ?? ((text: string): unknown => parseYaml(text) as unknown);
  /** Eine Anfrage an den Pseudonymizer, mit Fenster nur auf ausdrücklichen Wunsch (`interactive`). `outcome` fehlt, wenn keine Antwort kam. */
  const ask = async (
    mode: Exclude<PseudonymizeMode, "off">, path: string, parts: TransformPart[], signal: AbortSignal, interactive = false,
  ): Promise<{ stop: PseudonymizeBatchStopReason } | { outcome: PseudonymizeOutcome | undefined }> => {
    // Der Schlüssel landet in der Tabelle, sobald jemand „hier lassen“ sagt: deshalb ein Hash, nie der Pfad.
    const req = { caller, documentKey: `docs-mirror:${sha256HexUtf8(path)}`, interactive, acceptSpaced: true, parts };
    let outcome: PseudonymizeOutcome | undefined;
    const run = await pseudonymizeBatch([{ key: "file", req }], {
      port: pseudonymizePort(app, mode, { strings: { lang: getLang() === "de" ? "de" : "en" } }),
      onItem: (_key, o) => { outcome = o; },
      onPlain: mode === "required" ? "stop" : "continue",
      signal,
    });
    return run.stopped === undefined ? { outcome } : { stop: run.stopped.reason };
  };

  /** Wo im zurückgehaltenen Ergebnis der Wert steht (Kit `held-places`). */
  const locate = (path: string, text: string, signal: AbortSignal): Promise<HeldPlace[]> => locateHeldPlaces(text, async (part) => {
    const answer = await ask("required", path, [part], signal);
    if ("stop" in answer || answer.outcome === undefined || answer.outcome.kind === "error") return "failed";
    return unchanged(answer.outcome, part) ? "clean" : "found";
  }, CHECK_PART);

  return {
    ready() {
      try {
        return !pseudonymizerWaits(app) && readPseudonymizerApi(app)?.status().state === "ready";
      } catch {
        return false;
      }
    },

    async protect(mode, path, bytes, signal): Promise<Protected> {
      try {
        const required = mode === "required";
        const unverifiable: Protected = { kind: "hold", why: "unverifiable" };
        const decoded = strictText(new Uint8Array(bytes).buffer);
        if (decoded === null) return required ? unverifiable : { kind: "write", bytes, checked: null };
        const bom = decoded.startsWith(BOM);
        const split = splitNote(bom ? decoded.slice(1) : decoded, yaml);
        const covered = frontmatterCovered(split, yaml);
        if (required && !covered) return unverifiable;

        // `.md` an Ordnernamen: sonst läse die Engine in „Dr.Huber“ den Namen als Endung und übersähe ihn.
        const segments = path.split("/");
        const names = segments.map((s, i) => (i === segments.length - 1 ? s : `${s}.md`));
        // Ein Zeilenumbruch vor dem Text: beginnt er selbst mit „---“, hielte die Engine das Folgende für einen Eigenschaften-Block und läse es nicht.
        const parts: TransformPart[] = [
          ...names.map((value, i): TransformPart => ({ id: `${PATH_PART}${i}`, kind: "filename", value })),
          ...split.parts.map((p) => (p.id === BODY_PART ? { ...p, value: `\n${p.value}` } : p)),
        ];
        const answer = await ask(mode, path, parts, signal, options.takeReview?.(path) ?? false);
        if ("stop" in answer) return { kind: "stop", why: answer.stop };
        const outcome = answer.outcome;
        if (outcome === undefined) return { kind: "error" };
        if (outcome.kind === "wait") return { kind: "hold", why: "waiting" };
        if (outcome.kind === "error") return { kind: "error" };
        if (outcome.kind === "plain") return required ? { kind: "error" } : { kind: "write", bytes, checked: null };

        const results = new Map(outcome.result.parts.map((p) => [p.id, p.value]));
        const pathHit = names.some((value, i) => results.get(`${PATH_PART}${i}`) !== value);
        if (required && pathHit) return unverifiable;
        const body = results.get(BODY_PART);
        if (body !== undefined && !body.startsWith("\n")) return { kind: "error" };
        const rewritten = rewriteNote(split, [...results].map(([id, value]) => ({ id, value: id === BODY_PART ? value.slice(1) : value })));
        if (!rewritten.ok) return unverifiable;

        // Die Kontrolle des ganzen Ergebnisses samt Eigenschaftsnamen und allem, was die Engine nie ersetzt.
        const whole = checkPart(CHECK_PART, rewritten.text);
        const control = await ask(mode, path, [whole], signal);
        if ("stop" in control) return { kind: "stop", why: control.stop };
        if (control.outcome === undefined || control.outcome.kind === "error") return { kind: "error" };
        const clean = unchanged(control.outcome, whole);
        if (required && !clean) return { kind: "hold", why: "unverifiable", places: await locate(path, rewritten.text, signal) };

        const checked = covered && !pathHit && clean ? "full" : "partial";
        // Nichts ersetzt: die Quelle byte-gleich. Sonst in den Zeilenenden und mit dem BOM der Quelle.
        if (rewritten.text === split.work) return { kind: "write", bytes, checked };
        const eol = decoded.includes("\r\n") ? rewritten.text.replace(/\n/g, "\r\n") : rewritten.text;
        return { kind: "write", bytes: new TextEncoder().encode(bom ? `${BOM}${eol}` : eol), checked };
      } catch {
        // Die Meldung bleibt draußen: sie kann Text des Dokuments tragen.
        return { kind: "error" };
      }
    },
  };
}
