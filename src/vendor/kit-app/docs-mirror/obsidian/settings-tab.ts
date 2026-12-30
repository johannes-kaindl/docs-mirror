// vendored from obsidian-kit@0.173.0, src/apps/docs-mirror/obsidian/settings-tab.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Einstellungen von Docs Mirror. Die Seite baut die Kit-Übersicht (`settings-overview`) aus zwei Fachbereichen: „Quelle“ (was gespiegelt wird) und „Lauf“ (wann ein Lauf startet und wann er vorher fragt).
// Elf Zeilen: eine Seite mit Abschnitten, keine Unterseiten. K1: Ordnermuster, ausgeschlossene Namen und Dateitypen sind Kit-Zeilenlisten (ein Eintrag je Zeile, Hinweis je Zeile); K5: die Größen und die
// Schwelle sind native Zahlenfelder mit Grenzen und Vorgabe (außerhalb der Grenzen speichert Obsidian nichts, das Feld behält die Eingabe). Nur die Wurzel bleibt ein eigenes Feld (Pfad außerhalb des Vaults,
// Rückmeldung je Grund).
import { type MirrorRootCheck } from "../../../kit/mirror-run";
import { PluginSettingTab, type App, type Plugin, type Setting, type SettingDefinitionItem } from "obsidian";
import { t, type StringKey } from "../strings";
import { getLang } from "../../../kit/i18n";
import { DEFAULT_SETTINGS, MB, type DocsMirrorSettings } from "../core/settings";
import { splitList } from "../../../kit/split-list";
import { parsePatterns } from "../../../kit/ignore";
import { lineListSettingDefinition } from "../../../kit-obsidian/line-list-setting";
import { buildSegmentedControl } from "../../../kit-obsidian/segmented-control";
import { PSEUDONYMIZE_MODES, type PseudonymizeMode } from "../../../kit-obsidian/pseudonymizer-call";
import { oneOf } from "../../../kit/settings_schema";
import { installSettingsOverviewRefresh, settingsOverviewDefinitions, type SettingsArea } from "../../../kit-obsidian/settings-overview";

/** Obergrenze für Größenfelder: 1 TB; darüber ist es ein Tippfehler. */
const MAX_BYTES = 1e12;
const MAX_THRESHOLD = 1e9;

/** Was der Tab vom Plugin braucht: lesen, die Einstellungen ändern, die Wurzel setzen. Kein Lauf, nirgends. */
export interface SettingsHost {
  settings: DocsMirrorSettings;
  /** Die gerätelokale Wurzel; leer, solange dieses Gerät nichts eingerichtet hat. */
  root: string;
  updateSettings(patch: Partial<DocsMirrorSettings>): Promise<void>;
  /** Prüft und speichert die Wurzel (nur gerätelokal); ändert nichts, wenn sie nicht gültig ist. */
  setRoot(raw: string): MirrorRootCheck;
}

type Note = { text: string; kind: "error" | "warning" | "hint" } | null;
type Outcome = { ok: true } | { ok: false; problem: StringKey };

/** Das eine eigene Feld: die Wurzel. */
interface FieldSpec {
  nameKey: StringKey;
  descKey: StringKey;
  /** Der Wert, wie das Feld ihn zeigt. */
  value: () => string;
  /** Prüft und speichert; schreibt nichts, wenn der Wert gleich geblieben ist. */
  commit: (text: string) => Outcome | Promise<Outcome>;
  /** Dauerhafter Hinweis unter dem Feld; nach jedem gültigen Speichern neu gerechnet. */
  note?: () => Note;
  /** Bei einem abgelehnten Wert springt das Feld auf den gespeicherten zurück (Wurzel: nein, der Pfad bleibt zum Korrigieren stehen). */
  revertOnError: boolean;
}

type ListKey = "patterns" | "excludedNames" | "extensions";
type ByteKey = "maxFileBytes" | "maxTotalBytes";
const isByteKey = (key: string): key is ByteKey => key === "maxFileBytes" || key === "maxTotalBytes";

const DOT = /^\./;

/** Die Einträge einer Liste aus dem Text des Felds: Muster zeilenweise (ein Komma gehört zum Muster), Namen und Dateitypen zeilen- oder kommaweise (so lasen es die alten Felder); ohne Doppelte. */
function listEntries(key: ListKey, entries: readonly string[]): string[] {
  const parts = key === "patterns" ? [...entries] : entries.flatMap((e) => splitList(e));
  const unique = [...new Set(parts)];
  return key === "extensions" ? [...new Set(unique.map((e) => e.replace(DOT, "").toLowerCase()).filter((e) => e !== ""))] : unique;
}

export class DocsMirrorSettingTab extends PluginSettingTab {
  /** `host` ist das Plugin selbst, auf den schmalen Vertrag verengt; so bleibt der Tab ohne Plugin-Klasse testbar. */
  constructor(app: App, plugin: Plugin, private readonly host: SettingsHost) {
    super(app, plugin);
    installSettingsOverviewRefresh(this, () => this.areas());
  }

  /** Eine Kit-Zeilenliste für ein Listenfeld der Einstellungen. Eine leere Liste lehnt sie ab (die Eingabe bleibt stehen, der Grund steht darunter). */
  private list(key: ListKey, nameKey: StringKey, descKey: StringKey, rows: number, validate?: (entry: string) => string | null): SettingDefinitionItem {
    return lineListSettingDefinition({
      name: t(nameKey), desc: t(descKey), rows, lang: getLang(), validate,
      value: () => this.host.settings[key].join("\n"),
      onChange: async (_text, entries) => {
        const items = listEntries(key, entries);
        if (items.length === 0) return t("settings.listEmpty");
        if (JSON.stringify(items) !== JSON.stringify(this.host.settings[key])) await this.host.updateSettings({ [key]: items });
        return undefined;
      },
    });
  }

  /** Die Zeilen nach Bereichen: zwei Fachbereiche, kein fester Bereich (die Wurzel ist die Sache des Plugins, kein Vault-Ordner). */
  private areas(): SettingsArea[] {
    return [
      {
        kind: "fach", name: t("settings.areaSource"), desc: t("settings.areaSourceDesc"),
        items: [
          { name: t("settings.root"), desc: t("settings.rootDesc"), render: (s) => { this.renderField(s, this.rootSpec()); } },
          this.list("patterns", "settings.patterns", "settings.patternsDesc", 6, (entry) => (parsePatterns(entry).invalid.length > 0 ? t("settings.patternInvalid") : null)),
          this.list("excludedNames", "settings.excludedNames", "settings.excludedNamesDesc", 3),
          this.list("extensions", "settings.fileTypes", "settings.fileTypesDesc", 3),
          { name: t("settings.dotFolders"), desc: t("settings.dotFoldersDesc"), control: { type: "toggle", key: "includeDotFolders" } },
          { name: t("settings.pseudonymize"), desc: t("settings.pseudonymizeDesc"), render: (s) => { this.renderPseudonymize(s); } },
        ],
      },
      {
        kind: "fach", name: t("settings.areaRun"), desc: t("settings.areaRunDesc"),
        items: [
          { name: t("settings.syncOnStart"), desc: t("settings.syncOnStartDesc"), control: { type: "toggle", key: "syncOnStart" } },
          { name: t("settings.copyCommands"), desc: t("settings.copyCommandsDesc"), control: { type: "toggle", key: "copyCommands" } },
          { name: t("settings.maxFile"), desc: t("settings.maxFileDesc"), control: { type: "number", key: "maxFileBytes", min: 1 / MB, max: MAX_BYTES / MB, defaultValue: DEFAULT_SETTINGS.maxFileBytes / MB } },
          { name: t("settings.totalSize"), desc: t("settings.totalSizeDesc"), control: { type: "number", key: "maxTotalBytes", min: 1 / MB, max: MAX_BYTES / MB, defaultValue: DEFAULT_SETTINGS.maxTotalBytes / MB } },
          { name: t("settings.threshold"), desc: t("settings.thresholdDesc"), control: { type: "number", key: "deleteThresholdFiles", min: 1, max: MAX_THRESHOLD, step: 1, defaultValue: DEFAULT_SETTINGS.deleteThresholdFiles } },
        ],
      },
    ];
  }

  /** Drei Stellungen als Segment-Schalter (UI-STANDARD §8), wie in mailstone; die Stellung wird bei jedem Zeichnen neu gelesen. */
  private renderPseudonymize(setting: Setting): void {
    setting.setName(t("settings.pseudonymize")).setDesc(t("settings.pseudonymizeDesc"));
    buildSegmentedControl<PseudonymizeMode>(setting.controlEl, {
      options: [
        { value: "off", label: t("settings.pseudonymizeOff") },
        { value: "if-available", label: t("settings.pseudonymizeIfAvailable") },
        { value: "required", label: t("settings.pseudonymizeRequired") },
      ],
      value: this.host.settings.pseudonymize,
      ariaLabel: t("settings.pseudonymize"),
      onChange: (v) => { void this.setControlValue("pseudonymize", v); },
    });
  }

  /** Rein deklarativ (Floor 1.15.1): Obsidian zeichnet die Seite selbst. Die Hilfe-Zeile setzt die Übersicht als ERSTES Element (UI-STANDARD §8). */
  getSettingDefinitions(): SettingDefinitionItem[] {
    return settingsOverviewDefinitions({ help: { repo: "docs-mirror" }, areas: this.areas(), lang: getLang() });
  }

  /** Host-Vertrag der deklarativen Controls. Die Größen stehen in Bytes und werden in Megabyte gezeigt (Basis 1000, wie `formatBytes`). */
  getControlValue(key: string): unknown {
    const value = (this.host.settings as unknown as Record<string, unknown>)[key];
    return isByteKey(key) && typeof value === "number" ? Math.round((value / MB) * 1e6) / 1e6 : value;
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    if (key === "includeDotFolders" || key === "syncOnStart" || key === "copyCommands") { await this.host.updateSettings({ [key]: Boolean(value) }); return; }
    if (key === "pseudonymize") {
      const mode = oneOf<PseudonymizeMode>(PSEUDONYMIZE_MODES)(value, this.host.settings.pseudonymize);
      if (mode !== this.host.settings.pseudonymize) await this.host.updateSettings({ pseudonymize: mode });
      return;
    }
    if (typeof value !== "number" || !Number.isFinite(value)) return;
    if (isByteKey(key)) {
      const bytes = Math.round(value * MB);
      if (value <= 0 || bytes < 1 || bytes > MAX_BYTES) return;
      if (bytes !== this.host.settings[key]) await this.host.updateSettings({ [key]: bytes });
    } else if (key === "deleteThresholdFiles") {
      if (!Number.isInteger(value) || value < 1 || value > MAX_THRESHOLD) return;
      if (value !== this.host.settings.deleteThresholdFiles) await this.host.updateSettings({ deleteThresholdFiles: value });
    }
  }

  /** Text- und Textarea-Felder speichern bei `blur`, nicht je Tastendruck (Lehre aus Shadow Tree): ein Speichern setzt den
   *  Fingerabdruck der Einstellungen um, und je Zeichen würde das Feld unter dem Cursor neu gebaut. Name und Beschreibung
   *  setzt der Hatch selbst, weil ungemessen ist, ob der native 1.13-Host sie vor `render` setzt. Der Hinweis hängt NACH
   *  `setDesc` im Beschreibungsbereich, denn `setDesc` leert ihn. */
  private renderField(setting: Setting, spec: FieldSpec): void {
    setting.setName(t(spec.nameKey)).setDesc(t(spec.descKey));
    const noteEl = setting.descEl.createDiv({ cls: "dmr-field-note" });
    const showNote = (note: Note): void => {
      noteEl.setText(note?.text ?? "");
      noteEl.toggleClass("is-error", note?.kind === "error");
      noteEl.toggleClass("is-warning", note?.kind === "warning");
    };
    showNote(spec.note?.() ?? null);

    const wire = (comp: { getValue(): string; setValue(v: string): unknown; inputEl: HTMLInputElement | HTMLTextAreaElement }): void => {
      comp.setValue(spec.value());
      comp.inputEl.setAttribute("aria-label", t(spec.nameKey));
      comp.inputEl.addEventListener("blur", () => {
        void (async () => {
          const result = await spec.commit(comp.getValue());
          if (result.ok) {
            comp.setValue(spec.value());
            showNote(spec.note?.() ?? null);
          } else {
            if (spec.revertOnError) comp.setValue(spec.value());
            showNote({ text: t(result.problem), kind: "error" });
          }
        })();
      });
    };
    setting.addText((tx) => { wire(tx); });
  }

  private rootSpec(): FieldSpec {
    const problems: Record<"empty" | "relative" | "tilde", StringKey> = { empty: "settings.rootEmpty", relative: "settings.rootRelative", tilde: "settings.rootTilde" };
    return {
      nameKey: "settings.root",
      descKey: "settings.rootDesc",
      revertOnError: false,
      value: () => this.host.root,
      note: () => (this.host.root === "/" ? { text: t("settings.rootSlash"), kind: "warning" } : { text: t("settings.rootNoClear"), kind: "hint" }),
      commit: (text) => {
        if (text.trim() === this.host.root) return { ok: true };
        const r = this.host.setRoot(text);
        return r.ok ? { ok: true } : { ok: false, problem: problems[r.problem] };
      },
    };
  }
}
