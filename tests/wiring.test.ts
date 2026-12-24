import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findVendoredCss, missingKitCss } from "./vendor/kit/kit-css";
import { makeFakeApp } from "./vendor/kit/obsidian-mock";
import DocsMirrorPlugin from "../src/main";

interface Registered { commands: { id: string }[]; views: Record<string, unknown>; settingTabs: unknown[]; registered: (() => unknown)[] }

describe("DocsMirrorPlugin (Verdrahtung)", () => {
  it("mounts the kit app on load: commands, view, setting tab, controller", async () => {
    const app = makeFakeApp();
    app.vault.configDir = ".obsidian";
    app.loadLocalStorage = () => null;
    app.saveLocalStorage = () => {};
    const plugin = new DocsMirrorPlugin(app as never, { id: "docs-mirror", name: "Docs Mirror", version: "0.0.0" } as never);
    await plugin.onload();
    const seen = plugin as unknown as Registered;
    expect(seen.commands.map((c) => c.id)).toEqual(["open", "sync-now", "show-plan", "recheck"]);
    expect(Object.keys(seen.views)).toEqual(["docs-mirror-view"]);
    expect(seen.settingTabs).toHaveLength(1);
    expect(plugin.controller.settings.syncOnStart).toBe(false);
    expect(plugin.controller.cli.defects).toEqual([]);
    expect(plugin.controller.cli.commands).toEqual(["docs-mirror:status", "docs-mirror:sync", "docs-mirror:plan", "docs-mirror:cancel"]);
    seen.registered.forEach((cb) => cb());
  });

  it("styles.css carries every vendored kit stylesheet constant (every *_CSS constant under src/vendor)", () => {
    expect(findVendoredCss("src/vendor").map((v) => v.name).sort()).toEqual([
      "DOCS_MIRROR_CSS",
      "LINE_LIST_CSS",
      "MODAL_TITLE_CSS",
      "PLAN_CARD_CSS",
      "SEGMENTED_CONTROL_CSS",
      "SETTINGS_OVERVIEW_CSS",
      "SETTING_BODY_HOST_CSS",
      "SETTING_STATUS_CSS",
      "STATUS_INDICATOR_CSS",
    ]);
    expect(missingKitCss("src/vendor", readFileSync("styles.css", "utf8"))).toEqual([]);
  });
});

describe("manifest", () => {
  it("carries the plugin id and is desktop-only (the source is read with Node fs)", () => {
    const m = JSON.parse(readFileSync("manifest.json", "utf8")) as { id: string; isDesktopOnly: boolean };
    expect(m.id).toBe("docs-mirror");
    expect(m.isDesktopOnly).toBe(true);
  });
});
