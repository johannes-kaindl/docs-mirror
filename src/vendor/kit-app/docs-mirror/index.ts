// vendored from obsidian-kit@0.173.0, src/apps/docs-mirror/index.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Docs Mirror als App im Kit: spiegelt die Dokumentationsordner vieler Repos einseitig in einen eigenen Vault (desktop-only, die Quelle wird mit Node gelesen).
 *  Das Plugin im Repo trägt nur Manifest, `main.ts` (Klasse `extends Plugin`, ruft `mountDocsMirror`) und `styles.css` (`STATUS_INDICATOR_CSS`, `PLAN_CARD_CSS`, `SEGMENTED_CONTROL_CSS` und `DOCS_MIRROR_CSS` aus `./styles`; der Index exportiert das CSS nicht, sonst läge es auch in `main.js`).
 *  Kein Export über das Haupt-Barrel; vendort wird `src/apps/docs-mirror/` über `tools/kit-sync` nach `src/vendor/kit-app/docs-mirror/`. */
import type { Plugin } from "obsidian";
import { initPluginLanguage } from "../../kit-obsidian/plugin-language";
import { DOCS_MIRROR_STRINGS, START_OVER } from "./strings";
import { DocsMirrorController } from "./obsidian/controller";
import { watchExternalSettings } from "../../kit-obsidian/external-settings";

export { DOCS_MIRROR_STRINGS, DOCS_MIRROR_STRINGS_EN, DOCS_MIRROR_STRINGS_DE } from "./strings";
export { DocsMirrorController } from "./obsidian/controller";

/** Registriert Texte, Einstellungen, Seitenleiste, Befehle, Ribbon, Einstellungs-Tab und den Startlauf; die Abmeldung hängt an `plugin.register`.
 *  Rückgabe ist der Controller (Zustand und Abläufe) für Verdrahtungstest und GUI-Smoke. Aufrufort: `onload`. */
export async function mountDocsMirror(plugin: Plugin): Promise<DocsMirrorController> {
  initPluginLanguage({ strings: DOCS_MIRROR_STRINGS });
  const controller = new DocsMirrorController(plugin);
  // Vor dem ersten loadData: Sync vom anderen Gerät neu einlesen (Kit `external-settings`).
  const external = watchExternalSettings(plugin, () => controller.settings, (data) => controller.reloadSettings(data), { startOver: START_OVER });
  await external.start(async () => {
    await controller.load();
    plugin.register(() => { controller.unload(); });
  });
  return controller;
}
