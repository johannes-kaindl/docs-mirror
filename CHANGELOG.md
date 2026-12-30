# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (without a `v` prefix).

## [Unreleased]

## [0.9.0] — 2026-12-30

### Security

- **New commands wait for your approval.** A Markdown file that brings a command of the form `<% … %>` which the copy in the vault does not hold yet is not written until you approve it, because a plugin such as Templater in the vault can run it. This applies to every sync (button, start of the vault, command line) and to **Review**. The waiting files are listed under **Not written**, one group per source folder, with **Approve** per file and **Approve all** per folder. An approval is stored on this device and holds for exactly that content of the source file; a later change without a new command is mirrored without asking. An approval does not overwrite a version that differs in the vault; the next sync treats such a file like any other. New setting **Always copy files with new commands**, off by default.
- A settings file (`data.json`) that cannot be read (half written, empty, damaged) stays as it is, and the plugin does not start with default settings, under which **Pseudonymize** is off. A notice offers **Start over with default settings**, which keeps the damaged file under another name; the command **Check settings file** shows the notice again. As soon as a readable version arrives, the plugin starts by itself.
- Answers of the command line show a control character from a file name as a replacement character (`format=json`: escaped), so it does not act on the terminal.
- While the Pseudonymizer cannot read its own settings, Markdown files wait for a later sync, also with **If available**, and the sync plan and the notice say why.

### Fixed

- Saved settings are read back. If a change did not reach the file, it is tried again, and then a notice says so. A notice also says when settings from another device replaced a change that had not reached the file.
- With a Pseudonymizer version that supports it, a value that is joined to a word or an underscore gets a space next to its placeholder, so that revealing finds the placeholder again.

## [0.8.0] — 2026-12-25

### Added

- **Review** next to each file that waits for review under **Not written** opens the review window of the Pseudonymizer for that one file. Once you have decided, the file is written; if you close the window or something in the file still cannot be checked, it stays held back.
- The sidebar names folder patterns that cannot be read and are ignored. Before, only the settings said so.

### Changed

- The command **Open sync sidebar** is now called **Open sidebar**. Hotkeys you assigned keep working.

### Fixed

- A ticked conflict is overwritten only if the file in the vault still has the content the plan was built from. A file that cannot be read is left as it is and reported.
- The total size limit now also counts mirrored files whose source folder cannot be read at the moment.
- A file that could not be written no longer leaves new empty folders behind.
- A folder pattern with many stars no longer freezes the window.
- An opened list under **Not written** stays open after the next sync.
- A setting you change at the moment a settings file arrives from another device is no longer set back to its older value.

### Security

- With **Pseudonymize** on, properties whose name contains letters such as ä or é are now read and pseudonymized. Before, **If available** left their value in plain text and **Required** held the file back. Files that were already mirrored stay as they are until they change or you run **Check mirrored files again**.

## [0.7.3] — 2026-12-23

### Fixed

- Docs: the README names Obsidian 1.16.2 as the minimum version.

## [0.7.2] — 2026-12-23

### Changed

- Requires Obsidian 1.16.2 or later.

### Fixed

- Docs: the security policy now says that a ticked conflict overwrites a file the plugin did not create, and names the latest release as the supported version.

## [0.7.1] — 2026-12-22

### Changed

- README: install from Community plugins first; settings screenshot updated.

## [0.7.0] — 2026-12-22

### Added

- Command "Check mirrored files again" re-checks unchanged files with the pseudonymizer.
- Command line action `docs-mirror:sync`.

### Changed

- Shorter description of the Pseudonymize setting.

### Fixed

- A cancelled run is reported as cancelled.

## [0.6.0] — 2026-12-13

### Added

- New setting “Pseudonymize” (Off / If available / Required) replaces personal data in Markdown files while mirroring (needs the Pseudonymizer plugin in the target vault). With Required, only checked Markdown files are written: attachments, and files where a known name would remain (code, comments, links, tags, property names), are not mirrored.

## [0.5.0] — 2026-12-06

### Changed

- The settings page is now an overview with sections (Source, Run) and a help line on top. Patterns, names and file types are lists of rows you can add to and remove from; size limits and the delete threshold are number fields (sizes in MB). Stored values keep working; no keys change.

## [0.4.0] — 2026-12-05

### Added

- Command line (Obsidian 1.12.2 or newer): `docs-mirror:status` shows the state, the counts of the last run and selected settings, `docs-mirror:plan` reads the sync plan that waits for confirmation, and `docs-mirror:cancel` tells a running sync to stop (with `dry-run`). Starting a sync and running a plan stay in the app.

### Changed

- Kit pins move to obsidian-kit 0.126.0 and code-kit 0.105.0. An error answer at the command line always follows the answer contract (a command that only changes plugin state says so, and no change is claimed without a path).

## [0.3.0] — 2026-12-03

### Changed

- The status line of the sidebar uses the shared status indicator of the kit: only the icon carries the colour, the text stays muted, the spinner turns slightly slower, and the screen-reader label is the visible status text (before: "Status: …").
- Internal: the whole plugin code moved to obsidian-kit; this repository keeps the manifest, the entry file and the stylesheet. Behaviour is unchanged apart from the status line.

## [0.2.0] — 2026-12-02

### Changed

- The sidebar tab is titled "Sync sidebar" (German: "Sync-Seitenleiste"), like the command that opens it; before it carried the plugin name.
- **Docs Mirror now needs Obsidian 1.15.1 or newer** (before: 1.11.4). The settings page is drawn by Obsidian itself from the plugin's definitions; the old `display()` fallback for older versions is gone.
- The help row of the settings uses the shared wording of the kit ("Getting started, how-tos and troubleshooting"). Kit pins move to obsidian-kit 0.116.0 and code-kit 0.97.0; nothing else changes.

## [0.1.1] — 2026-12-01

### Fixed

- The plugin description ends with a full stop, as the community store asks for.

### Changed

- Kit pins move to obsidian-kit 0.115.0 and code-kit 0.96.0. The values of this device (source folder, record, fingerprint, last run) are kept by the kit's device store under the same keys; a value that cannot be stored still fails the run with a message. The sidebar opens through the kit: when Obsidian gives no sidebar leaf, it opens in a tab instead of not at all. Settings open and the language is set through the kit as well.
- **The size limits count in megabytes of 1000 × 1000 bytes, the same as the size the plan shows.** The settings field "Largest file" and "Total size limit" used 1024 × 1024, so a limit of 1000 MB read as 1.07 GB in the plan. The unchanged old defaults (5 MiB and 1 GiB) become 5 MB and 1000 MB; a value you set yourself stays as it is in bytes.
- Kit pins move to obsidian-kit 0.111.0 and code-kit 0.91.1 (before: 0.95.0 and 0.75.0); the store scanner `eslint-plugin-obsidianmd` moves to 0.6.0. Settings are read with `validateSettings` of the kit, folders are made with `ensureDir` (missing parents included), the check of a written temp file compares bytes with `bytesEqual`, file types are read with `splitFileName` (a dot file such as `.md` has no file type and is skipped, as Obsidian does not show it either).
- **The command that opens the sidebar drops the plugin name from its name (UI-STANDARD §11).** The palette shows "Docs Mirror: Open sync sidebar" instead of "Docs Mirror: Open Docs Mirror" (German: "Sync-Seitenleiste öffnen"); the ribbon tooltip of the sync icon reads the same. The command id stays, so bound hotkeys keep working.
- The comparison before a run (source, record and vault) no longer blocks the interface: it pauses regularly, shows "Comparing files: n of total" in the status line, and the cancel button works during it. This matters most when many files already exist in the vault and this device has no record yet, for example on a second computer.

## [0.1.0] — 2026-11-12

First version.

### Added

- One-way mirror from the source root into the vault: the `docs` folders of many repositories keep their path below the root, so relative links inside a `docs` folder keep working.
- Folder patterns in `.gitignore` style, default `**/docs`: one pattern per line, `!` takes a folder out again, curly braces match literally, lines the plugin cannot read are ignored with a warning.
- Plan before any write: files are classified as new, changed, unchanged, to delete, edited in the vault, conflict, or only in the vault. The sidebar shows the plan in one group per class (at most 200 paths each), the size the vault would have afterwards, and the files that could not be checked in unreadable folders.
- Confirmation for five reasons: the first run, many deletions (at least 20 files and 20 percent of the recorded files), changed settings, a mirror above the total size limit, and conflicts. If the plan changes between confirmation and execution, the run waits again with the new plan.
- Per-device record of mirrored files (path, sizes, times, content hash), kept in local storage and never in the vault: only recorded files are deleted or overwritten.
- Conflicts with files the plugin did not create are never overwritten unless you tick them ("Overwrite all" and "Overwrite none" are available). A file with the same content is taken over into the record without a write. Conflicts of case, Unicode form, folder type or an unreadable source file are never overwritten.
- Files edited in the vault are overwritten with the source version; the confirmation dialog marks such a run with a warning-styled button. A recorded file whose source is gone but that was edited in the vault stays, and the plugin forgets it.
- Safeguards: nothing is deleted when the source root is missing, unreadable or yields no files; the vault is left out of the scan when it lies below the source root (symbolic links are resolved), and a run whose source root is the vault itself is refused.
- Writes go through temporary files that are read back and compared with the source bytes before they replace the target; a source file that changes during the run is reported as an error and skipped. Cancelling finishes the file being written and keeps the record of what was written.
- Start run when the vault loads (off by default): it begins 2,000 ms after the workspace is ready, opens no dialog, and waits in the sidebar with a notice if it needs confirmation.
- Sidebar with a status line (icon and text, never color alone), progress (entries read while the source is scanned, then files written), a cancel button and a card for the last run with its counters; the card is hidden while a run is in progress.
- Settings for the source root (per device), folder patterns, excluded names, file types, largest file, total size limit, confirmation threshold, dot folders and the start run.
- Commands "Open Docs Mirror", "Sync docs now" and "Show sync plan" (opens the sidebar with a plan that is already waiting), and a ribbon icon.
- Interface texts in English (canonical) and German.
- Documentation after Diátaxis: getting started, how-to guides for folder patterns and conflicts, references for settings, plan and commands, and an explanation of the one-way design, the record and the safeguards, indexed in `docs/README.md`.
- Pauses of the scan and write loops run over a message channel instead of a timer, so a window whose timers are throttled cannot turn a run into hours of waiting (measured on the real source with 127,177 entries: 11,559 entries in 20 seconds with a timer pause of 250 ms, the whole scan in 2.4 seconds with the channel).
- Desktop only; the plugin reads the source with Node.js. Measured so far: Obsidian 1.15.0 on macOS; Windows, Linux and mobile are not measured.
