# AGENTS.md

Orientierung für KI-Agenten und Mitwirkende an diesem Repository. Workspace-weite Standards (comply-or-explain): siehe `../../workspace/_docs/CONVENTIONS.md` (maintainer-lokal, nicht Teil dieses Repos, ignorieren, falls im Klon nicht vorhanden).

**Profil:** `ts-node` · `obsidian-plugin`.

**Stand 2026-12-01:** Version 0.1.1 ist veröffentlicht (Tag `0.1.1`, Repo öffentlich): Beschreibung mit Punkt nach der Store-Warnung bei der Erst-Einreichung, dazu die Stände aus Welle 34 bis 39 (Planung mit Pausen und Abbruch, Befehlsname „Open sync sidebar“, Größen in MB zur Basis 1000, Kit 0.115.0). Johannes hat im Store eingereicht; gelistet ist das Plugin noch nicht, den Review-Stand liest er im Developer Dashboard ab (Dach-Handover). GUI-Smoke 47/0/1 von 48 (`docs/SMOKE.md`, dort auch: zwei Fortschritts-Phasen zeigen nie denselben Text); Nutzer-Doku unter `docs/`.

## Project character

**Projekt:** `docs-mirror` (Docs Mirror), ein Obsidian-Plugin, das die `docs`-Ordner vieler Repos einseitig (Repo nach Vault) in einen kleinen, eigenen Vault spiegelt. Desktop-only, weil die Quelle mit Node `fs` gelesen wird. Auslöser sind ein Befehl, der Knopf in der Seitenleiste und der Schalter „Beim Vault-Start synchronisieren“ (Standard aus); kein Dauerlauf, kein Dateiwächter. Das Telefon bekommt die Dateien über Obsidian Sync, nicht über das Plugin. Autor: Johannes Kaindl.

**Spec und Plan (verbindlich):** Coding-Cockpit, `25_Coding/obsidian-plugins/_SDD/2026-10-28-docs-mirror-design.md` und `…-docs-mirror-plan.md` (CORE-META-14: Specs, Pläne und Task-Reports leben im Cockpit, nicht im Repo). Anlass, Store-Nachbarn und Entscheidungen: Tasks `_Tasks/Docs-Spiegel-Plugin — …` und `_Tasks/Docs-Mirror — …` im Cockpit.

**Anti-Ziele (aus der Spec, gelten bei jeder Änderung):** keine Datei im Vault geht verloren, die nicht vom Plugin stammt; ein falscher oder leerer Quellpfad leert den Vault nicht; der Vault-Start wird nicht langsamer; der Vault wächst nicht unbemerkt über das Sync-Kontingent; ein Abbruch hinterlässt keine halbe Datei.

## Architektur-Karte

```
src/main.ts                 Plugin: Befehle, Ribbon, Startlauf (2000 ms nach onLayoutReady), Läufe, Host der Ansicht
src/core/                   rein, ohne obsidian-Import (check:pure)
  settings.ts               DocsMirrorSettings, loadSettings, validateRoot
  scan.ts                   scanSource: Quelle → Dateien, Kollisionen, unlesbare Ordner; Symlinks und Übergrößen werden übersprungen
  plan.ts                   buildPlan: Scan + Manifest + Vault → Klassen (new, changed, unchanged, delete, conflict, vault-modified, vault-only)
  guards.ts                 checkGuards: Löschschutz, Schwelle, Fingerabdruck, Gesamtgröße, Konflikte
  apply.ts                  applyPlan: erst Löschungen, dann Schreiben über Temp-Datei, Teil-Manifest auch nach Abbruch
  runner.ts                 Lauf: Scan → Plan → Sicherungen → bestätigen oder ausführen; speichert Zustand
  manifest.ts, fingerprint.ts, run-info.ts, view-model.ts
src/obsidian/               einzige Stellen mit Vault- und Quellzugriff
  vault-io.ts               VaultPort über app.vault.adapter; Temp-Ordner unter configDir
  source-fs.ts              SourcePort über Node fs (lstat, nur lesend), nur Desktop
  device-state.ts           gerätelokaler Zustand über app.loadLocalStorage
  view.ts, plan-view.ts     Seitenleiste (ItemView) und Plan-Vorschau
  settings-tab.ts           Einstellungen (rein deklarativ, Floor 1.15.1, kein display())
  confirm-run.ts            Bestätigung über den Kit-Dialog
src/i18n/strings.ts         alle Texte, EN kanonisch, DE vollständig
src/vendor/kit/, src/vendor/kit-obsidian/   Snapshots aus obsidian-kit und code-kit (Stand je VENDOR.json, Pin in tools/kit-sync.json), nie von Hand
fixtures/source, fixtures/vault   Quelle und Vault für den GUI-Smoke
scripts/gui-smoke.ts        CDP-Treiber gegen eine Zweitinstanz (Rezept im Dateikopf)
scripts/probe-adapter.ts    Adapter-Messung (docs/ADAPTER-MESSUNG.md)
```

## Architecture principles

- **Reiner Kern ohne `obsidian`-Import (PROF-OBS-03/04).** `src/core/` ist in Node ohne DOM testbar; nur `main.ts` und `src/obsidian/` importieren `obsidian`; `npm run check:pure` prüft das.
- **Kit-first.** Vor einer neuen Funktion `../REGISTRY.md` und `naehte_suche.py` lesen; Bausteine aus `src/vendor/` sind Snapshots und werden nie von Hand geändert; neue exportierte reine Funktionen sind gate-pflichtig.
- **Schreiben über die Vault-API, Lesen der Quelle über `fs`.** Der Vault wird nur über `app.vault.adapter` (VaultPort) geändert; die Quelle wird nur gelesen (Desktop-Gate, lazy `require`).
- **Gerätelokaler Zustand.** Wurzel, Manifest, Fingerabdruck und letzter Lauf liegen in `app.loadLocalStorage` und gelangen nie auf ein anderes Gerät.

## Commands

- `npm run gate` lintet, prüft Typen, testet, prüft die Reinheit des Kerns und baut; Pflicht vor jedem Commit.
- `npm run lint` (Zero Warnings), `npm test`, `npm run check:pure`, `npm run build` einzeln.
- `npm run typecheck` prüft `src/`; `npm run typecheck:test` prüft `tests/` (`tsconfig.test.json`); `npm run typecheck:scripts` prüft `scripts/` und überspringt sich mit Hinweis, wenn `../tools/obsidian-cdp` (Dach-Checkout) fehlt.
- `npm run deploy` baut und kopiert `main.js`, `manifest.json`, `styles.css` nach `$OBSIDIAN_PLUGIN_DIR`.
- `npm run smoke:gui -- --setup` baut Quelle und Vault im Staging (`$STAGING_VAULTS_DIR`); `npm run smoke:gui -- --port <port>` fährt den Smoke gegen die Zweitinstanz.
- `npm run probe:adapter -- --port <port>` misst die Adapter-Semantik neu.
- `python3 ../tools/treiber_check.py` prüft die Treiber-Regeln des Dachs.

## Conventions

- Texte ausschließlich in `src/i18n/strings.ts`; `tests/strings.test.ts` prüft die Schlüsselmengen. Zählformen heißen `<base>.one` und `<base>.many`.
- `src/core` bleibt obsidian-frei. Vor einer neuen Funktion `../REGISTRY.md` und `python3 ../tools/funktionsinventur/naehte_suche.py <wörter>`; neue exportierte reine Funktionen sind gate-pflichtig (`../tools/bibliothek/gate.py`).
- Vendorte Dateien nie von Hand editieren; Re-Vendoring läuft über das Dach (`tools/kit-sync`).
- In den Vault wird nur über `app.vault.adapter` geschrieben (`VaultPort`); die Quelle wird nur gelesen (`readdir`, `lstat`, `readFile`).
- CSS-Präfix `dmr-`, nur Theme-Variablen, kein `!important`, kein `:has()` (heute in `styles.css` gemessen: keines davon).
- Markdown-Dateien: ein Absatz je Zeile.
- Release nur über den Master (CORE-AGENT-14); `npm run release` braucht das Dach (`../tools/release/`).

## Gotchas

- **Adapter-Semantik (2026-10-28, Obsidian 1.15.0, `docs/ADAPTER-MESSUNG.md`):** `rename` wirft, wenn das Ziel existiert, und wenn der Elternordner fehlt. Darum: `applyPlan` entfernt das alte Ziel vor `replace`, Elternordner vor dem Schreiben anlegen (`mkdirp`).
- **`rmdir(path, false)` wirft auch auf einem leeren Ordner** (EISDIR). `removeIfEmpty` prüft zweimal per `list` und ruft dann `rmdir(dir, true)`; Restfenster: legt in Millisekunden ein anderer Prozess eine Datei an, wird sie mitgelöscht.
- **`adapter.list` nennt Dateien im configDir** (`.obsidian/…`); der Port schließt configDir aus.
- **`stat` direkt nach `rename` sieht die Datei, der Vault-Index (`getAbstractFileByPath`) noch nicht.** Darum nur über den Adapter arbeiten, nie über TFile.
- **Temp-Datei-Folge:** scheitert `rename` nach dem Entfernen des Ziels, fehlt die Datei. Der Manifest-Eintrag entfällt, der nächste Lauf schreibt sie als neu; `clearTemp` räumt Reste. Ob Obsidian Sync den Temp-Ordner (`<configDir>/plugins/docs-mirror/tmp`) hochlädt, ist ungemessen (Task-Note im Cockpit, vor dem ersten großen Lauf zu klären).
- **Gerätelokaler Zustand:** Wurzel, Manifest, Fingerabdruck und letzter Lauf liegen in `app.loadLocalStorage` je Vault und Gerät, nie in `data.json` und nie im Vault. Ein zweites Gerät startet „nicht eingerichtet“. Ein Manifest über 2 MB meldet eine Notice.
- **Wurzel pro Lauf eingefroren:** `perform` baut den Quellanschluss einmal. Ein Wurzelwechsel mitten im Lauf wirkt erst im nächsten Lauf (Smoke O7, 2026-10-28).
- **Fokus beim Neuaufbau:** `render()` merkt den Fokus über `data-dmr-focus`; ohne das fiel er auf `body` (Smoke O4c, Commit 74c5da7, 2026-10-28).
- **Ordnermuster kennen keine Brace-Globs.** `**/{docs,doc}` ist ein wörtliches Muster und trifft nur einen Ordner namens `{docs,doc}` (gemessen 2026-10-29 mit `src/vendor/kit/ignore.ts`). Je Zeile ein Muster schreiben; im Feld „Ordnermuster“ trennen nur Zeilenumbrüche, ein Komma gehört zum Muster. Die Einstellungs-Beschreibung sagt es, `tests/patterns-literal.test.ts` belegt es. Die frühere Plugin-Funktion `parseList` (Klammertiefe) und `foldKey` hat der Gegenleser am 2026-10-30 abgelehnt; sie sind durch `splitList` und `foldCase` aus code-kit 0.44.0 ersetzt.
- **`replace` löscht nie ein Ziel selbst (2026-10-29, B1 der Gesamt-Review):** `rename` wirft bei vorhandenem Ziel, und das schützt eine Datei, die erst nach dem Planen entstand; das alte Ziel entfernt nur `applyPlan` (Test `tests/apply.test.ts` „B1“, `tests/vault-io.test.ts`).
- **Die Wurzel darf den Vault nicht enthalten (2026-10-29, I1):** liegt der Vault unter der Wurzel, schließt der Scan ihn über `skipPaths` aus, sonst läse der nächste Lauf die Spiegelkopien als Quelle; ist die Wurzel der Vault, blockiert der Lauf (`vault-is-root`). Der Basispfad kommt je Lauf aus `FileSystemAdapter.getBasePath()`; Symlinks löst der reine Vergleich nicht auf (`src/core/vault-location.ts`).
- **Fokus-Rückfall über `data-dmr-group` (2026-10-29):** fehlt das fokussierte Element nach dem Neuaufbau (etwa eine abgehakte Zeile), fällt der Fokus auf die Zusammenfassung seiner Gruppe zurück (`GROUP_ATTR` in `src/obsidian/plan-view.ts`, Commit ff763e7); ohne den Rückfall landete er auf `body`.
- **Kollisionen auf APFS:** Namen, die sich nur in Groß- und Kleinschreibung oder in NFC/NFD unterscheiden, zählen als Konflikt `case-collision` und werden nie überschrieben (Messung 2026-10-28: `gross.md` trifft `Gross.md`, NFD trifft NFC).
- **Symlinks und Dateien über `maxFileBytes` oder mit fremder Endung fallen aus dem Scan.** War so eine Datei schon gespiegelt, plant der Lauf ihre Löschung im Vault. Das ist gewollt (Spec § 3), gehört aber in die Nutzer-Doku.
- **Pausen laufen über `MessageChannel`, nicht über `window.setTimeout` (2026-11-12, `src/main.ts`, `createMacrotaskPause`).** Das vendorte Zeittor stempelt vor dem `await`; ist die Pause lang (gedrosseltes Fenster), ist es danach sofort wieder fällig, und jeder Eintrag des Scans kostet eine Pause. Am echten Scan (127.177 Einträge) gemessen: Zeitgeber mit 250 ms je Pause 11.559 Einträge in 20 s, Kanal 2,4 s gesamt. Die Drosselung selbst ließ sich in der Zweitinstanz nicht nachstellen (0 von 2 gültigen verdeckten Armen, Task vom 2026-10-31); der Hänger vom 2026-10-31 abends bleibt ohne bewiesene Ursache. Regressionstest in `tests/main.test.ts` (Mutationsprobe: Zeitgeber 3 rot, Mikrotask 1 rot).
- **Dach-Suche:** `grep` ist auf diesem Rechner ugrep und respektiert `.gitignore`; für Suchen über Repos `/usr/bin/grep` (Belege 2026-09-16, 2026-10-03).
- **Vault unter der Wurzel (2026-10-29):** Einträge im Manifest unter einem neu ausgeschlossenen Vault-Teilbaum werden zu `delete` (Aufräumen eigener Kopien, mit Schwelle und Bestätigung; `vault-only` bleibt unangetastet). Die Vault-Erkennung löst Wurzel und Basispfad im Host über `realpath` auf (`src/obsidian/real-paths.ts`), damit Symlinks und `/tmp` gegen `/private/tmp` sie nicht umgehen.

## Abweichungen von der Leitkonvention

Keine gegen die Leitkonvention. Abweichungen von der Spec, vom Master übernommen (Task-Note „Plan weicht in drei Punkten von der Spec ab“, 2026-10-28): Vorschau ohne `buildReviewList`, Klasse `vault-missing`, eigene Schreibfolge statt atomarem Ersetzen.

Offen (Stand 2026-10-31): `devDependencies.obsidian` ist auf 1.13.1 gepinnt (Commit `1f1019d`). Die Hilfe-Zeile in den Einstellungen verlinkt auf GitHub (`docs/README.md` und Issues); die Datei liegt im Repo, das Ziel auf GitHub existiert erst nach dem Spiegeln.
