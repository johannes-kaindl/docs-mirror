# Docs Mirror

> 🇬🇧 English · [🇩🇪 Deutsch](README.de.md)

**Copies the `docs` folders of many repositories, one way, into a small Obsidian vault that you can read on desktop and phone.**

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE) [![Docs: CC BY-SA 4.0](https://img.shields.io/badge/docs-CC%20BY--SA%204.0-lightgrey.svg)](LICENSE-DOCS) ![Platform](https://img.shields.io/badge/platform-Obsidian%201.16.2%2B%20%C2%B7%20desktop%20only-7c3aed)

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/hero.png" width="820" alt="Obsidian with the mirrored repository docs in the file explorer, one mirrored note open, and the Docs Mirror sidebar showing a sync plan that waits for confirmation"></p>

The repositories stay the source of truth. The vault is a reading view: it is never written back into a repository.

The plugin is desktop-only because it reads the source folders with Node.js. On your phone, read the vault through Obsidian Sync; the plugin does not run there.

## What it does

- Finds every folder that matches the folder patterns (default `**/docs`) under one source root, so a new repository appears without any configuration.
- Keeps each file under its path below the source root, so relative links inside a `docs` folder keep working.
- Builds a plan before it writes: new, changed, unchanged, to delete, conflicts, and files that exist only in the vault.
- Shows the plan in the sidebar. The first run always waits for your confirmation. If the plan changes between your confirmation and the execution, the run waits again and shows the new plan.
- Deletes and overwrites only files that the plugin mirrored, as recorded in its per-device list. A file already in the vault that the plugin did not create is a conflict: it is overwritten only when you tick it, and if its content equals the source it is adopted into the record without a write. Files that exist only in the vault are never touched.
- Overwrites files you edited in the vault with the source version. A run that waits for confirmation lists them as "edited in the vault"; a run without other reasons overwrites them directly.
- Refuses to delete anything when the source root is missing or yields no files.
- Asks for confirmation before a run with one of five reasons: the first run; many deletions (threshold); settings changed since the last run; the mirrored size exceeds the total size limit; conflicts. Conflicts are overwritten only when you tick them, and case and type conflicts are never overwritten. Details: [Sync plan reference](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/reference-plan.md) and [What does a conflict mean](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/how-to-conflicts.md).
- Holds back a Markdown file that brings a new command of the form `<% … %>` (a plugin such as Templater can run it) until you approve it in the sidebar, per file or per source folder.
- Skips symbolic links, hidden (dot) folders unless you include them, files above the size limit, and file types you did not list.
- Writes each file through a temporary file, so no file is ever left half-written; an interrupted replacement can leave a file missing until the next run restores it.

## Requirements

- **Obsidian 1.16.2 or later**, desktop only (`isDesktopOnly: true` in `manifest.json`). The plugin reads the source folders with Node.js, so it does not load on mobile.
- A **source root**: a folder on the same computer that contains your repositories. You enter its absolute path in the settings.
- A **separate, empty vault** for the mirror. Do not use the workspace itself as the vault.
- For reading on the phone: Obsidian Sync (or another way to sync the vault). The plugin itself does not sync.

## Installation

**Community plugin list (recommended):** *Settings* → *Community plugins* → *Browse* → search for **"Docs Mirror"** → install and enable.

To install it by hand, download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/johannes-kaindl/docs-mirror/releases/latest), copy them into `<vault>/.obsidian/plugins/docs-mirror/` and enable the plugin in the community plugins settings.

To build it from source, run `npm install` and then `npm run build`.

For a first setup, follow [docs/getting-started.md](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/getting-started.md). The rest of the documentation is indexed in [docs/README.md](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/README.md).

## Usage

1. Enable **Docs Mirror** in Settings → Community plugins.
2. Open the plugin's settings and enter the absolute path of your source root under **Source root**. Until it is set, the sidebar shows **Not set up**.
3. Open the sidebar with the ribbon icon or the command **Open sidebar**, then click **Sync now**.
4. The first run never writes directly. The sidebar shows the sync plan; check it, tick any conflict you want to overwrite, click **Run plan** and confirm in the dialog.
5. Later runs go through without a question unless one of the five reasons above applies. If a run waits, it stays in the sidebar until you confirm or cancel it.

<a href="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/first-plan.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/thumbs/first-plan.png" width="380" alt="The sidebar on the first run: status Waiting for confirmation and a sync plan listing 13 new files and one file that exists only in the vault"></a><br><sub>Click the preview for the full-size image</sub>

<a href="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/plan.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/thumbs/plan.png" width="380" alt="A later sync plan with all groups open: one new, one changed, one to delete, one edited in the vault, one conflict with a checkbox and Overwrite all and Overwrite none, one file only in the vault"></a><br><sub>Click the preview for the full-size image</sub>

<a href="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/result.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/thumbs/result.png" width="380" alt="The sidebar after a run: status Up to date and the last-run card with the counts for new, changed, unchanged, deleted, overwritten, skipped and errors"></a><br><sub>Click the preview for the full-size image</sub>

Step by step with the reasons behind it: [Getting started](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/getting-started.md).

### Commands

- **Open sidebar:** opens the sidebar. A ribbon icon does the same.
- **Sync docs now:** runs a sync. The sidebar button does the same.
- **Show sync plan:** opens the sidebar with a plan that is waiting for confirmation. If no plan is waiting, it says so. **Check mirrored files again** appears while **Pseudonymize** is on: it checks unchanged files again, for names the table learned after they were mirrored. All commands, buttons and messages: [docs/reference-commands.md](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/reference-commands.md).

## Command line

The plugin adds commands to Obsidian's command line interface (it has to be switched on in Obsidian's general settings; the interface exists since Obsidian 1.12.2, and this plugin needs 1.16.2 anyway). They run as `obsidian <command>`, work against the running desktop app and answer in English. For a vault that is not the default vault, put `vault=<name>` **in front of** the command; otherwise the answer is `Error: Command … not found`. The exit code of the command line is 0 even when a call fails: an error is a line `Error: …` on standard output, or `"ok":false` with `format=json`.

| Command | Parameters | What it does |
|---|---|---|
| `docs-mirror:status` | `format=json` | Reads: the state (as in the sidebar), whether this device has a source folder, whether a plan is waiting and why, the counts of the last run, the number of mirrored files and selected settings. The source folder itself is not shown |
| `docs-mirror:plan` | `limit=` (paths per group, default 50), `format=json` | Reads: the sync plan that waits for confirmation, with its reasons and the paths relative to the source folder. No waiting plan, or a run under way: an empty answer that says so |
| `docs-mirror:sync` | `delete=true` (required), `dry-run`, `format=json` | Starts a run like **Sync now** and answers as soon as it has started. A run that needs confirmation writes nothing; the plan waits. A file that brings a new command is not written until you approve it in the sidebar |
| `docs-mirror:cancel` | `dry-run`, `format=json` | Tells a running sync to stop, like the **Cancel** button. Without a run, or when the run was already told to stop, it answers `unchanged` |

Running a waiting plan is not available on the command line: it stays in the app. Setting the source folder stays in the settings.

The examples come from a device without a source folder (answers shortened where marked with `…`):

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

- **Besides the answer**, `cancel` writes no vault file itself. The run it stops finishes the file it is working on and starts no further one; if it was already writing, it saves its record of mirrored files and the last run on the device.

## Configuration

All settings are in Settings → Docs Mirror. The source root is stored per device and must be set on each device; the other settings are saved in the plugin's `data.json`.

<a href="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/settings.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/docs-mirror/main/docs/images/thumbs/settings.png" width="380" alt="The Docs Mirror settings: the help row, the Source section with source root, folder patterns, excluded names, file types, dot folders and Pseudonymize, and the Run section with sync on start, largest file, total size limit and confirmation threshold"></a><br><sub>Click the preview for the full-size image</sub>

- **Source root:** the absolute path of the folder whose repositories are mirrored. `~` and relative paths are refused.
- **Folder patterns:** one pattern per line, relative to the source root. Matching folders are mirrored with everything below them. See [Adjust the folder patterns](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/how-to-folder-patterns.md).
- **Excluded names:** folder and file names that are never mirrored, one per line (a comma also separates names). Defaults: `node_modules`, `.git`, `dist`, `build`, `__pycache__`, `.venv`.
- **File types:** extensions that are mirrored, one per line (a comma also separates them). Defaults: `md`, `canvas`, `base`, `png`, `jpg`, `jpeg`, `gif`, `svg`, `webp`, `pdf`.
- **Largest file:** files above this size are skipped. Given in megabytes. Default: 5 MB.
- **Total size limit:** a run that would leave more data in the vault than this asks for confirmation first. Given in megabytes. Default: 1000 MB (1 GB).
- **Confirmation threshold:** a run that deletes at least this many files, and at least a fifth of the mirrored files, asks for confirmation first. Default: 20 files. The one-fifth share is fixed and not adjustable.
- **Dot folders:** include folders whose names start with a dot. Off by default.
- **Pseudonymize:** replaces personal data in Markdown files with placeholders while mirroring. Needs the Pseudonymizer plugin in this vault. **Off** (default) copies files as they are. **If available** writes plain text if Pseudonymizer is missing, not set up or locked; while it cannot read its own settings, Markdown files wait for a later sync. **Required** writes only checked Markdown files: attachments, and files where a known name would remain, are not mirrored. Nothing in code, comments, links, URLs, tags or property names is replaced, and a name that no rule detects cannot be found. A file that waits for review shows a **Review** button in the sidebar: it opens the Pseudonymizer review window for that file and writes it afterwards.
- **Always copy files with new commands:** off by default. When off, a Markdown file that brings a command of the form `<% … %>` which the vault copy does not hold yet is listed under **Not written** and written only after **Approve** (per file) or **Approve all** (per source folder). The approval is stored on this device and holds for exactly that content.
- **Sync when the vault starts:** run a sync two seconds after the workspace is ready. Off by default. If the run needs confirmation, it waits in the sidebar and shows a notice instead of a dialog. The start run is skipped silently if a run, a confirmation or a waiting plan already exists. Every setting in detail: [Settings reference](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/reference-settings.md).

If the settings file of the plugin (`data.json`) cannot be read, the plugin does not start with default settings: a notice says so and offers to start over, and the command **Check settings file** shows it again.

## How it works

A run has four steps. The plugin reads the source only; it writes only into the vault, only through Obsidian's vault adapter.

1. **Scan.** It walks the source root with Node.js (`readdir`, `lstat`, read-only), keeps the folders that match the folder patterns and collects their files. Symbolic links, excluded names, unlisted file types and files above the size limit are skipped. If the vault lies below the source root, it is left out of the scan.
2. **Plan.** It compares the scan with the vault and with the record of files it mirrored earlier (kept per device in Obsidian's local storage, never in the vault). Each file becomes new, changed, unchanged, to delete, conflict, edited in the vault, or vault only.
3. **Guards.** A missing or empty source blocks the run, so a wrong path cannot empty the vault. Five reasons make the run wait for your confirmation in the sidebar: the first run, many deletions, changed settings, the size limit, conflicts.
4. **Apply.** Deletions come first. Each file is then written to a temporary file and moved into place, and the record is saved in steps, so an abort keeps what was already done.

Why changes flow only one way, what the record is for and what the plugin never touches: [docs/explanation-how-it-works.md](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/explanation-how-it-works.md). The module layout is in `AGENTS.md`.

## Limits

- The mirror is one way. Changes in the vault are never copied back to the repositories. Why, and what is measured: [docs/explanation-how-it-works.md](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/explanation-how-it-works.md).
- There is no file watcher and no schedule. A sync runs when you start it or, if you turned it on, when the vault starts.
- A mirrored file is deleted from the vault when its source disappears, becomes a symbolic link, exceeds the size limit or changes to a type you did not list, but only if you did not edit it in the vault; an edited file stays there, and the plugin forgets it and never deletes it.
- Links that leave the `docs` folder, such as `../src/…`, break in the vault.
- The plugin does not read `.gitignore`. Use the excluded names and folder patterns instead.
- Mirror into one vault from one device only; each device keeps its own record, so two devices would overwrite each other's files.
- The total size limit compares the size of the mirror after the run with the limit, not the growth of a single run.

## Documentation

New here? Start with [Getting started](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/getting-started.md). Something not working? The [commands, buttons and messages](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/reference-commands.md) page lists every notice with its cause and what to do. The [documentation index](https://github.com/johannes-kaindl/docs-mirror/blob/main/docs/README.md) lists everything; it follows the Diátaxis scheme:

- **Tutorial** — set up Docs Mirror once, run the first sync and read the vault on your phone.
- **How-to guides** — choose which folders are mirrored; understand a conflict and decide what to do with it.
- **Reference** — every setting, the sync plan, the commands, buttons and messages.
- **Explanation** — why changes flow only from the repositories into the vault, what the per-device record is for, and what the plugin deletes and never touches.

## Status

Released versions and their changes are listed in the [changelog](CHANGELOG.md).

## Contributing

Issues and pull requests are welcome. Run `npm run gate` before a commit; see [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`AGENTS.md`](AGENTS.md).

## License

- **Code:** AGPL-3.0-or-later ([`LICENSE`](LICENSE); dual-license option in [`LICENSING.md`](LICENSING.md)).
- **Docs/text:** CC BY-SA 4.0 ([`LICENSE-DOCS`](LICENSE-DOCS)).

Copyright © 2026 Johannes Kaindl.
