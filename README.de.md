# Docs Mirror

> [🇬🇧 English](README.md) · 🇩🇪 Deutsch

**Kopiert die `docs`-Ordner vieler Repositories einseitig in einen kleinen Obsidian-Vault, den du auf Desktop und Telefon lesen kannst.**

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE) [![Docs: CC BY-SA 4.0](https://img.shields.io/badge/docs-CC%20BY--SA%204.0-lightgrey.svg)](LICENSE-DOCS) ![Platform](https://img.shields.io/badge/platform-Obsidian%201.16.2%2B%20%C2%B7%20desktop%20only-7c3aed)

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/hero.png" width="820" alt="Obsidian mit den gespiegelten Repository-Docs im Dateibaum, einer geöffneten gespiegelten Notiz und der Docs-Mirror-Seitenleiste mit einem Sync-Plan, der auf Bestätigung wartet"></p>

Die Repositories bleiben die Quelle der Wahrheit. Der Vault ist eine Leseansicht: Er wird nie zurück in ein Repository geschrieben.

Das Plugin läuft nur auf dem Desktop, weil es die Quellordner mit Node.js liest. Auf dem Telefon liest du den Vault über Obsidian Sync; dort läuft das Plugin nicht.

## Was es tut

- Findet unter einem Quellordner alle Ordner, die einem Ordnermuster entsprechen (Standard `**/docs`), damit ein neues Repository ohne Konfiguration erscheint.
- Hält jede Datei unter ihrem Pfad unterhalb des Quellordners, damit relative Links innerhalb eines `docs`-Ordners weiter funktionieren.
- Bildet vor dem Schreiben einen Plan: neu, geändert, unverändert, zu löschen, Konflikte und Dateien, die nur im Vault liegen.
- Zeigt den Plan in der Seitenleiste. Der erste Lauf wartet immer auf deine Bestätigung. Ändert sich der Plan zwischen deiner Bestätigung und der Ausführung, wartet der Lauf erneut und zeigt den neuen Plan.
- Löscht und überschreibt nur Dateien, die das Plugin gespiegelt hat, so wie es sie in seiner Liste pro Gerät verzeichnet. Eine Datei, die schon im Vault liegt und das Plugin nicht angelegt hat, ist ein Konflikt: Sie wird nur überschrieben, wenn du sie ankreuzt; hat sie den Inhalt der Quelle, wird sie ohne Schreiben in die Liste übernommen. Dateien, die nur im Vault liegen, fasst es nie an.
- Überschreibt Dateien, die du im Vault bearbeitet hast, mit der Fassung aus der Quelle. Ein Lauf, der auf deine Bestätigung wartet, führt sie in der Vorschau als „im Vault verändert“; ein Lauf ohne andere Gründe überschreibt sie direkt.
- Löscht nichts, wenn der Quellordner fehlt oder keine Dateien liefert.
- Fragt vor einem Lauf nach, wenn einer von fünf Gründen vorliegt: der erste Lauf; viele Löschungen (Schwelle); die Einstellungen haben sich seit dem letzten Lauf geändert; der gespiegelte Vault überschreitet die Gesamtgrößen-Grenze; Konflikte. Konflikte werden nur überschrieben, wenn du sie ankreuzt; Konflikte bei Groß- und Kleinschreibung sowie bei Typen werden nie überschrieben. Einzelheiten (englisch): [Sync plan reference](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/reference-plan.md) und [What does a conflict mean](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/how-to-conflicts.md).
- Hält eine Markdown-Datei, die einen neuen Befehl der Art `<% … %>` mitbringt (ein Plugin wie Templater kann ihn ausführen), zurück, bis du sie in der Seitenleiste freigibst, je Datei oder je Quellordner.
- Überspringt symbolische Links, Punkt-Ordner (wenn du sie nicht einschließt), Dateien über der Größengrenze und Dateitypen, die du nicht aufgenommen hast.
- Schreibt jede Datei über eine Temp-Datei; keine Datei bleibt halb geschrieben zurück, eine unterbrochene Ersetzung kann aber eine Datei fehlen lassen, bis der nächste Lauf sie wiederherstellt.

## Voraussetzungen

- **Obsidian 1.16.2 oder neuer**, nur Desktop (`isDesktopOnly: true` in `manifest.json`). Das Plugin liest die Quellordner mit Node.js und lädt deshalb nicht auf dem Telefon.
- Ein **Quellordner**: ein Ordner auf demselben Rechner, der deine Repositories enthält. Seinen absoluten Pfad trägst du in den Einstellungen ein.
- Ein **eigener, leerer Vault** für den Spiegel. Nimm nicht den Arbeitsbereich selbst als Vault.
- Zum Lesen auf dem Telefon: Obsidian Sync (oder ein anderer Weg, den Vault zu synchronisieren). Das Plugin synchronisiert nicht selbst.

## Installation

**Community-Plugin-Liste (empfohlen):** *Einstellungen* → *Community-Plugins* → *Durchsuchen* → nach **„Docs Mirror“** suchen → installieren und aktivieren.

Für eine manuelle Installation lädst du `main.js`, `manifest.json` und `styles.css` aus dem [neuesten Release](https://github.com/johannes-kaindl/docs-mirror/releases/latest) herunter, kopierst sie nach `<Vault>/.obsidian/plugins/docs-mirror/` und aktivierst das Plugin in den Community-Plugins.

Zum Bauen aus dem Quellcode führst du `npm install` und danach `npm run build` aus.

Für die Ersteinrichtung folge [docs/getting-started.md](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/getting-started.md). Die übrige Dokumentation (englisch) steht im Verzeichnis [docs/README.md](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/README.md).

## Verwendung

1. Aktiviere **Docs Mirror** unter Einstellungen → Community-Plugins.
2. Öffne die Einstellungen des Plugins und trage unter **Quellordner** den absoluten Pfad deines Quellordners ein. Solange er fehlt, zeigt die Seitenleiste **Nicht eingerichtet**.
3. Öffne die Seitenleiste über das Ribbon-Symbol oder den Befehl **Seitenleiste öffnen** und klicke **Jetzt synchronisieren**.
4. Der erste Lauf schreibt nie direkt. Die Seitenleiste zeigt den Sync-Plan; prüfe ihn, kreuze Konflikte an, die du überschreiben willst, klicke **Plan ausführen** und bestätige im Fenster.
5. Spätere Läufe gehen ohne Rückfrage durch, solange keiner der fünf Gründe oben zutrifft. Wartet ein Lauf, bleibt er in der Seitenleiste, bis du ihn bestätigst oder abbrichst.

<a href="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/first-plan.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/thumbs/first-plan.png" width="380" alt="Die Seitenleiste beim ersten Lauf: Status „Waiting for confirmation“ und ein Sync-Plan mit 13 neuen Dateien und einer Datei, die nur im Vault liegt"></a><br><sub>Vorschau anklicken für das Bild in voller Größe</sub>

<a href="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/plan.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/thumbs/plan.png" width="380" alt="Ein späterer Sync-Plan mit allen Gruppen offen: eine neue, eine geänderte, eine zu löschende, eine im Vault veränderte Datei, ein Konflikt mit Kästchen sowie „Overwrite all“ und „Overwrite none“, eine Datei nur im Vault"></a><br><sub>Vorschau anklicken für das Bild in voller Größe</sub>

<a href="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/result.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/thumbs/result.png" width="380" alt="Die Seitenleiste nach einem Lauf: Status „Up to date“ und die Karte zum letzten Lauf mit den Zahlen zu neu, geändert, unverändert, gelöscht, überschrieben, übersprungen und Fehlern"></a><br><sub>Vorschau anklicken für das Bild in voller Größe</sub>

Schritt für Schritt mit den Gründen dahinter (englisch): [Getting started](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/getting-started.md).

### Befehle

- **Seitenleiste öffnen:** öffnet die Seitenleiste. Das Ribbon-Symbol tut dasselbe.
- **Docs jetzt synchronisieren:** startet einen Lauf. Der Knopf in der Seitenleiste tut dasselbe.
- **Sync-Plan anzeigen:** öffnet die Seitenleiste mit dem Plan, der auf Bestätigung wartet. Wartet kein Plan, sagt es das. **Gespiegelte Dateien erneut prüfen** erscheint, solange **Pseudonymisieren** an ist: Es prüft unveränderte Dateien noch einmal, für Namen, die erst nach dem Spiegeln in die Tabelle kamen. Alle Befehle, Knöpfe und Meldungen (englisch): [docs/reference-commands.md](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/reference-commands.md).

## Kommandozeile

Das Plugin ergänzt Befehle an der Kommandozeile von Obsidian (sie muss in den allgemeinen Einstellungen von Obsidian eingeschaltet sein; es gibt sie seit Obsidian 1.12.2, und dieses Plugin braucht ohnehin 1.16.2). Aufruf: `obsidian <befehl>`; die Befehle arbeiten gegen die laufende Desktop-App und antworten auf Englisch. Für einen Vault, der nicht der Standard-Vault ist, steht `vault=<Name>` **vor** dem Befehl; sonst lautet die Antwort `Error: Command … not found`. Der Exit-Code der Kommandozeile ist auch bei Fehlern 0: Ein Fehler steht als Zeile `Error: …` auf der Standardausgabe bzw. mit `format=json` als `"ok":false`.

| Befehl | Parameter | Was er tut |
|---|---|---|
| `docs-mirror:status` | `format=json` | Liest: den Zustand (wie in der Seitenleiste), ob dieses Gerät einen Quellordner hat, ob ein Plan wartet und warum, die Zahlen des letzten Laufs, die Zahl der gespiegelten Dateien und ausgewählte Einstellungen. Der Quellordner selbst wird nicht gezeigt |
| `docs-mirror:plan` | `limit=` (Pfade je Gruppe, Standard 50), `format=json` | Liest: den Sync-Plan, der auf Bestätigung wartet, mit seinen Gründen und den Pfaden relativ zum Quellordner. Wartet keiner oder läuft ein Lauf, sagt die leere Antwort das |
| `docs-mirror:sync` | `delete=true` (Pflicht), `dry-run`, `format=json` | Startet einen Lauf wie **Jetzt synchronisieren** und antwortet, sobald er läuft. Braucht der Lauf eine Bestätigung, schreibt er nichts; der Plan wartet. Eine Datei, die einen neuen Befehl mitbringt, wird erst nach deiner Freigabe in der Seitenleiste geschrieben |
| `docs-mirror:cancel` | `dry-run`, `format=json` | Sagt einem laufenden Abgleich, dass er aufhören soll, wie der Knopf **Abbrechen**. Ohne Lauf, oder wenn ihm das schon gesagt wurde, lautet die Antwort `unchanged` |

Einen wartenden Plan ausführen geht an der Kommandozeile nicht: das bleibt in der App. Der Quellordner wird weiter in den Einstellungen gesetzt.

Die Beispiele stammen von einem Gerät ohne Quellordner (mit `…` gekürzt):

```text
$ obsidian docs-mirror:status
docs-mirror …: 4 commands, contract 1
…
state state: not-configured
state configured: false
state running: false
state plan_waiting: false
state waiting_reasons: none
state mirrored_files: 0
state last_run: never
state sync_on_start: true
state folder_patterns: **/docs, **/handbook
…

$ obsidian docs-mirror:plan
No sync plan is waiting for confirmation: this device has no source folder yet; set it in the settings of the plugin.

$ obsidian docs-mirror:plan format=json
{"contract":1,"ok":true,"command":"docs-mirror:plan","effect":"none","paths":[],"data":{"waiting":false,"state":"not-configured","reasons":[],"groups":[]}}

$ obsidian docs-mirror:cancel dry-run format=json
{"contract":1,"ok":true,"command":"docs-mirror:cancel","effect":"none","paths":[],"dry_run":true,"planned":{"effect":"unchanged","paths":[]},"state_only":true,"data":{"running":false}}

$ obsidian docs-mirror:cancel
No sync run is under way.

$ obsidian docs-mirror:plan limit=0 format=json
{"contract":1,"ok":false,"command":"docs-mirror:plan","error":{"code":"usage","message":"parameter \"limit\" has to be a whole number from 1 up, got \"0\""}}

$ obsidian docs-mirror:status bogus=1
Error: unknown parameter: bogus (usage) Usage: docs-mirror:status [format=json]
```

- **Neben der Antwort** schreibt `cancel` selbst keine Datei im Vault. Der angehaltene Lauf bringt die Datei zu Ende, an der er arbeitet, und beginnt keine weitere; hat er schon geschrieben, speichert er seine Liste der gespiegelten Dateien und den letzten Lauf auf dem Gerät.

## Konfiguration

Alle Einstellungen stehen unter Einstellungen → Docs Mirror. Der Quellordner wird gerätelokal gespeichert und muss auf jedem Gerät gesetzt werden; die übrigen Einstellungen liegen in der `data.json` des Plugins.

<a href="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/settings.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/thumbs/settings.png" width="380" alt="Die Einstellungen von Docs Mirror (englische Oberfläche): Hilfe-Zeile, der Abschnitt Source mit Quellordner, Ordnermustern, ausgeschlossenen Namen, Dateitypen, Punkt-Ordnern und Pseudonymisierung und der Abschnitt Run mit Sync beim Vault-Start, größter Datei, Gesamtgröße und Bestätigungsschwelle"></a><br><sub>Vorschau anklicken für das Bild in voller Größe</sub>

- **Quellordner:** der absolute Pfad des Ordners, dessen Repositories gespiegelt werden. `~` und relative Pfade werden abgelehnt.
- **Ordnermuster:** ein Muster je Zeile, relativ zum Quellordner. Passende Ordner werden mit allem darunter gespiegelt. Siehe [Adjust the folder patterns](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/how-to-folder-patterns.md) (englisch).
- **Ausgeschlossene Namen:** Ordner- und Dateinamen, die nie gespiegelt werden, einer je Zeile (ein Komma trennt ebenfalls). Standard: `node_modules`, `.git`, `dist`, `build`, `__pycache__`, `.venv`.
- **Dateitypen:** Dateiendungen, die gespiegelt werden, eine je Zeile (ein Komma trennt ebenfalls). Standard: `md`, `canvas`, `base`, `png`, `jpg`, `jpeg`, `gif`, `svg`, `webp`, `pdf`.
- **Größte Datei:** Dateien über dieser Größe werden übersprungen. Angabe in Megabyte. Standard: 5 MB.
- **Gesamtgrößen-Grenze:** ein Lauf, der den gespiegelten Vault über diese Größe brächte, fragt vorher nach. Angabe in Megabyte. Standard: 1000 MB (1 GB).
- **Schwelle für Bestätigung:** ein Lauf, der mindestens so viele Dateien löscht und dabei mindestens ein Fünftel der gespiegelten Dateien trifft, fragt vorher nach. Standard: 20 Dateien. Der Fünftel-Anteil ist fest und nicht einstellbar.
- **Punkt-Ordner:** Ordner einbeziehen, deren Name mit einem Punkt beginnt. Standardmäßig aus.
- **Pseudonymisieren:** ersetzt beim Spiegeln personenbezogene Daten in Markdown-Dateien durch Platzhalter. Braucht das Plugin Pseudonymizer in diesem Vault. **Aus** (Standard) kopiert die Dateien unverändert. **Wenn verfügbar** schreibt Klartext, wenn Pseudonymizer fehlt, nicht eingerichtet oder gesperrt ist; kann er seine eigenen Einstellungen nicht lesen, warten Markdown-Dateien auf einen späteren Lauf. **Verlangt** schreibt nur geprüfte Markdown-Dateien: Anhänge und Dateien, in denen ein bekannter Name stehen bliebe, werden nicht gespiegelt. In Code, Kommentaren, Links, URLs, Tags und Eigenschaftsnamen wird nichts ersetzt, und einen Namen, den keine Regel erkennt, kann niemand finden. Eine Datei, die auf Prüfung wartet, hat in der Seitenleiste den Knopf **Prüfen**: Er öffnet das Prüffenster des Pseudonymizers für diese Datei und schreibt sie danach.
- **Dateien mit neuen Befehlen immer kopieren:** standardmäßig aus. Ist der Schalter aus, steht eine Markdown-Datei, die einen Befehl der Art `<% … %>` mitbringt, den die Kopie im Vault noch nicht hat, unter **Nicht geschrieben** und wird erst nach **Freigeben** (je Datei) oder **Alle freigeben** (je Quellordner) geschrieben. Die Freigabe liegt auf diesem Gerät und gilt für genau diesen Inhalt.
- **Beim Vault-Start synchronisieren:** zwei Sekunden nach dem Laden des Arbeitsbereichs einen Lauf starten. Standardmäßig aus. Braucht der Lauf eine Bestätigung, wartet er in der Seitenleiste und zeigt eine Mitteilung statt eines Fensters. Ist schon ein Lauf, eine Bestätigung oder ein wartender Plan vorhanden, entfällt der Startlauf still. Jede Einstellung im Einzelnen (englisch): [Settings reference](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/reference-settings.md).

Lässt sich die Einstellungsdatei des Plugins (`data.json`) nicht lesen, startet es nicht mit Standardwerten: Ein Hinweis sagt das und bietet an, neu zu beginnen; der Befehl **Einstellungsdatei prüfen** zeigt ihn wieder.

## Funktionsweise

Ein Lauf hat vier Schritte. Das Plugin liest die Quelle nur; es schreibt nur in den Vault, und zwar nur über den Vault-Adapter von Obsidian.

1. **Scan.** Es geht mit Node.js (`readdir`, `lstat`, nur lesend) durch den Quellordner, behält die Ordner, die einem Ordnermuster entsprechen, und sammelt ihre Dateien. Symbolische Links, ausgeschlossene Namen, nicht aufgenommene Dateitypen und Dateien über der Größengrenze fallen heraus. Liegt der Vault unter dem Quellordner, bleibt er außerhalb des Scans.
2. **Plan.** Es vergleicht den Scan mit dem Vault und mit der Liste der Dateien, die es früher gespiegelt hat (pro Gerät im lokalen Speicher von Obsidian, nie im Vault). Jede Datei wird neu, geändert, unverändert, zu löschen, Konflikt, im Vault verändert oder nur im Vault.
3. **Schutz.** Eine fehlende oder leere Quelle blockiert den Lauf, damit ein falscher Pfad den Vault nicht leert. Fünf Gründe lassen den Lauf in der Seitenleiste auf deine Bestätigung warten: der erste Lauf, viele Löschungen, geänderte Einstellungen, die Größengrenze, Konflikte.
4. **Ausführen.** Zuerst die Löschungen. Jede Datei wird dann in eine Temp-Datei geschrieben und an ihren Platz verschoben, und die Liste wird schrittweise gespeichert, sodass ein Abbruch behält, was schon erledigt ist.

Warum Änderungen nur in eine Richtung fließen, wofür die Liste da ist und was das Plugin nie anfasst (englisch): [docs/explanation-how-it-works.md](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/explanation-how-it-works.md). Den Modulaufbau beschreibt die `AGENTS.md`.

## Grenzen

- Der Spiegel ist einseitig. Änderungen im Vault werden nie in die Repositories zurückkopiert. Warum, und was gemessen ist (englisch): [docs/explanation-how-it-works.md](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/explanation-how-it-works.md).
- Es gibt keinen Dateiwächter und keinen Zeitplan. Ein Lauf startet, wenn du ihn anstößt oder, wenn du es eingestellt hast, beim Start des Vaults.
- Eine gespiegelte Datei wird im Vault gelöscht, wenn ihre Quelle verschwindet, ein symbolischer Link wird, die Größengrenze überschreitet oder sie in einen nicht aufgenommenen Dateityp wechselt; das gilt aber nur, wenn du sie im Vault nicht bearbeitet hast. Eine dort bearbeitete Datei bleibt liegen, und das Plugin vergisst sie und löscht sie nie.
- Links, die aus dem `docs`-Ordner hinausführen, etwa `../src/…`, brechen im Vault.
- Das Plugin liest keine `.gitignore`. Nutze stattdessen die ausgeschlossenen Namen und die Ordnermuster.
- Spiegle in einen Vault nur von einem Gerät aus; jedes Gerät führt seine eigene Liste, zwei Geräte würden sich gegenseitig die Dateien überschreiben.
- Die Gesamtgrößen-Grenze vergleicht die Größe des Spiegels nach dem Lauf mit der Grenze, nicht den Zuwachs eines einzelnen Laufs.

## Dokumentation

Neu hier? Beginne mit [Getting started](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/getting-started.md) (englisch). Etwas funktioniert nicht? Die Seite [Commands, buttons and messages](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/reference-commands.md) (englisch) nennt jede Meldung mit Ursache und dem, was zu tun ist. Der [Doku-Index](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/README.md) (englisch) führt alles auf; er folgt dem Diátaxis-Schema:

- **Tutorial** — Docs Mirror einmal einrichten, den ersten Abgleich fahren und den Vault auf dem Handy lesen.
- **Anleitungen** — wählen, welche Ordner gespiegelt werden; einen Konflikt verstehen und entscheiden, was damit geschieht.
- **Referenz** — jede Einstellung, der Sync-Plan, die Befehle, Knöpfe und Meldungen.
- **Erklärung** — warum Änderungen nur von den Repositories in den Vault fließen, wofür die Liste je Gerät da ist und was das Plugin löscht und nie anfasst.

## Stand

Die veröffentlichten Versionen und ihre Änderungen stehen im [Changelog](CHANGELOG.md) (englisch).

## Mitwirken

Issues und Pull Requests sind willkommen. Führe vor einem Commit `npm run gate` aus; siehe [`CONTRIBUTING.md`](CONTRIBUTING.md) und [`AGENTS.md`](AGENTS.md).

## Lizenz

- **Code:** AGPL-3.0-or-later ([`LICENSE`](LICENSE); Dual-License-Option in [`LICENSING.md`](LICENSING.md)).
- **Doku/Text:** CC BY-SA 4.0 ([`LICENSE-DOCS`](LICENSE-DOCS)).

Copyright © 2026 Johannes Kaindl.
