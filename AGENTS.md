# AGENTS.md

Orientierung für KI-Agenten und Mitwirkende an diesem Repository. Workspace-weite Standards (comply-or-explain): siehe `../../workspace/_docs/CONVENTIONS.md` (maintainer-lokal, nicht Teil dieses Repos, ignorieren, falls im Klon nicht vorhanden).

**Profil:** `ts-node` · `obsidian-plugin`.

**Stand 2026-12-03:** 0.3.0 ist der letzte Release (Tag auf origin, am 2026-12-04 nachgemessen), mit dem Umzug des gesamten Fachcodes ins Kit (Welle 41, App `docs-mirror`). Im Store ist der Eintrag Entwurf, bis Johannes „Publish“ drückt. GUI-Smoke: `docs/SMOKE.md`; Nutzer-Doku unter `docs/`.

**Stand 2026-12-04:** Auf Branch `feat/cli` (nicht released) sind `docs-mirror:status`, `docs-mirror:plan` und `docs-mirror:cancel` am Obsidian-CLI angebunden (App im Kit, Pin auf den Commit des Kit-Branches `feat/rk-docs-mirror`, nach dessen Merge auf den Tag heben); Beweis am echten CLI nur auf einem Gerät ohne Quellordner, README § „Command line“.

## Project character

**Projekt:** `docs-mirror` (Docs Mirror), ein Obsidian-Plugin, das die `docs`-Ordner vieler Repos einseitig (Repo nach Vault) in einen kleinen, eigenen Vault spiegelt. Desktop-only, weil die Quelle mit Node `fs` gelesen wird. Auslöser sind ein Befehl, der Knopf in der Seitenleiste und der Schalter „Beim Vault-Start synchronisieren“ (Standard aus); kein Dauerlauf, kein Dateiwächter. Das Telefon bekommt die Dateien über Obsidian Sync, nicht über das Plugin. Autor: Johannes Kaindl.

**Spec und Plan (verbindlich):** Coding-Cockpit, `25_Coding/obsidian-plugins/_SDD/2026-10-28-docs-mirror-design.md` und `…-docs-mirror-plan.md` (CORE-META-14: Specs, Pläne und Task-Reports leben im Cockpit, nicht im Repo). Anlass, Store-Nachbarn und Entscheidungen: Tasks `_Tasks/Docs-Spiegel-Plugin — …` und `_Tasks/Docs-Mirror — …` im Cockpit.

**Anti-Ziele (aus der Spec, gelten bei jeder Änderung):** keine Datei im Vault geht verloren, die nicht vom Plugin stammt; ein falscher oder leerer Quellpfad leert den Vault nicht; der Vault-Start wird nicht langsamer; der Vault wächst nicht unbemerkt über das Sync-Kontingent; ein Abbruch hinterlässt keine halbe Datei.

## Architektur-Karte

```
Kit (`obsidian-kit` `src/apps/docs-mirror/`, hier vendort unter `src/vendor/kit-app/docs-mirror/`):
core/        rein, ohne obsidian: settings, scan, plan, guards, apply, runner, manifest, fingerprint,
             run-info, view-model, vault-location
obsidian/    controller (Zustand und Läufe), vault-io (VaultPort über app.vault.adapter), source-fs
             (Node fs, nur lesend), real-paths, device-state, view, plan-view, settings-tab, confirm-run
strings.ts   alle Texte EN/DE (DOCS_MIRROR_STRINGS_EN/DE), tn für Zählformen
styles.ts    DOCS_MIRROR_CSS
index.ts     mountDocsMirror(plugin)
Plugin:
src/main.ts           ruft mountDocsMirror, hält den Controller (plugin.controller)
styles.css            STATUS_INDICATOR_CSS + DOCS_MIRROR_CSS, wortgleich
fixtures/source, fixtures/vault   Quelle und Vault für den GUI-Smoke
scripts/gui-smoke.ts  CDP-Treiber gegen eine Zweitinstanz (Rezept im Dateikopf)
scripts/probe-adapter.ts   Adapter-Messung (docs/ADAPTER-MESSUNG.md)
```

## Architecture principles

- **Kein eigener Fachcode im Plugin (Zielbild Johannes 2026-12-02).** Eine Fachänderung heißt: im Kit ändern und testen, Kit-Tag, hier Pin heben und neu vendoren (`sh tools/sync-kit.sh`), `styles.css` nachziehen, Gate, GUI-Smoke. Reinheit des Kerns (PROF-OBS-03/04) bewacht das Kit-Gate.
- **Schreiben über die Vault-API, Lesen der Quelle über `fs`.** Der Vault wird nur über `app.vault.adapter` (VaultPort) geändert; die Quelle wird nur gelesen (Desktop-Gate, lazy `require`).
- **Gerätelokaler Zustand.** Wurzel, Manifest, Fingerabdruck und letzter Lauf liegen in `app.loadLocalStorage` und gelangen nie auf ein anderes Gerät.

## Commands

- `npm run gate` lintet, prüft Typen, testet und baut; Pflicht vor jedem Commit.
- `npm run lint` (Zero Warnings), `npm test`, `npm run build` einzeln.
- `npm run typecheck`, `typecheck:test`, `typecheck:scripts` (überspringt sich mit Hinweis ohne `../tools/obsidian-cdp`).
- `sh tools/sync-kit.sh [--check]` vendort nach den Pins in `tools/kit-sync.json`.
- `npm run deploy` baut und kopiert `main.js`, `manifest.json`, `styles.css` nach `$OBSIDIAN_PLUGIN_DIR`.
- `npm run smoke:gui -- --setup` baut Quelle und Vault im Staging (`$STAGING_VAULTS_DIR`); `npm run smoke:gui -- --port <port>` fährt den Smoke gegen die Zweitinstanz.
- `npm run probe:adapter -- --port <port>` misst die Adapter-Semantik neu.
- `python3 ../tools/treiber_check.py` prüft die Treiber-Regeln des Dachs.

## Conventions

- Fachcode, Texte und Tests gehören ins Kit, nicht hierher; vendorte Dateien nie von Hand editieren.
- `styles.css` ist eine Kopie der Kit-Konstanten; `tests/wiring.test.ts` (`missingKitCss`) wird rot, wenn sie abweicht.
- CSS-Präfix `dmr-`, nur Theme-Variablen, kein `!important`, kein `:has()`.
- Markdown-Dateien: ein Absatz je Zeile.
- Release nur über den Master (CORE-AGENT-14); `npm run release` braucht das Dach (`../tools/release/`).

## Gotchas

- **Fallen des Spiegels** (Adapter-Semantik, `replace`, Wurzel mit Vault darin, Pausen über `MessageChannel`, APFS-Kollisionen) stehen in `docs/internal/gotchas.md`.
- **Dach-Suche:** `grep` ist auf diesem Rechner ugrep und respektiert `.gitignore`; für Suchen über Repos `/usr/bin/grep` (Belege 2026-09-16, 2026-10-03).

## Context index

- Bevor du die App im Kit änderst oder ein Verhalten des Spiegels beurteilst: `docs/internal/gotchas.md`.

## Abweichungen von der Leitkonvention

Keine gegen die Leitkonvention. Abweichungen von der Spec, vom Master übernommen (Task-Note „Plan weicht in drei Punkten von der Spec ab“, 2026-10-28): Vorschau ohne `buildReviewList`, Klasse `vault-missing`, eigene Schreibfolge statt atomarem Ersetzen.

Offen (geprüft 2026-12-03): `devDependencies.obsidian` ist auf 1.13.1 gepinnt (Commit `1f1019d`), der Floor ist 1.15.1.
