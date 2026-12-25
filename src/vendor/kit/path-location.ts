// vendored from code-kit@0.145.0, src/ts/pure/path-location.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Where one directory lies relative to another, on file system paths as strings (an export target, a vault beside a source
 *  folder): below it, the same, or outside. Whole segments only, `\` like `/`, NFC, no case difference unless `caseSensitive`.
 *
 *  `.` segments and doubled or trailing slashes are dropped and `..` is resolved by name. **Symlinks are not resolved** — only
 *  the caller with the file system can do that (`realpath` both first). A relative and an absolute path are never inside each
 *  other; two leading slashes (UNC) read like one. An empty root holds nothing.
 *
 *  Not for vault paths: `folder-scope` asks that question, with the reading a write boundary needs.
 *
 *  Origin: obsidian-kit `apps/docs-mirror/core/vault-location.ts` `locateVault` (Welle 48). Two differences: the app did not
 *  resolve `..` (`/a/b/../c` counted as below `/a/b`, with `rel` `../c`) nor drop `.` and doubled slashes, and it read an empty
 *  root as the file system root. Pure, no I/O, linear. */
import { foldCase } from "./fold-case";

export type PathLocation = { kind: "outside" } | { kind: "same" } | { kind: "below"; rel: string };

export interface LocatePathOptions {
  /** Default `false` (macOS, Windows). `true` for a case-sensitive file system. */
  caseSensitive?: boolean;
}

function parse(path: string): { absolute: boolean; segments: string[] } {
  const p = path.normalize("NFC").replace(/\\/g, "/");
  const absolute = p.startsWith("/");
  const segments: string[] = [];
  for (const segment of p.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment !== "..") segments.push(segment);
    else if (segments.length > 0 && segments[segments.length - 1] !== "..") segments.pop();
    else if (!absolute) segments.push(segment);
  }
  return { absolute, segments };
}

/** Where `path` lies relative to `root`; `rel` is `/`-separated, NFC, spelled as in `path`. `null` or blank is outside. */
export function locatePath(root: string, path: string | null, options: LocatePathOptions = {}): PathLocation {
  if (root.trim() === "" || path === null || path.trim() === "") return { kind: "outside" };
  const r = parse(root);
  const v = parse(path);
  const key = options.caseSensitive === true ? (s: string): string => s : foldCase;
  // Segment by segment, so a folding that changes the length (ß → ss) cannot move the cut.
  if (r.absolute !== v.absolute || v.segments.length < r.segments.length || !r.segments.every((s, i) => key(s) === key(v.segments[i] ?? ""))) {
    return { kind: "outside" };
  }
  const rest = v.segments.slice(r.segments.length);
  // A relative path that still climbs (`..` left over) is not below anything it does not name.
  if (rest[0] === "..") return { kind: "outside" };
  return rest.length === 0 ? { kind: "same" } : { kind: "below", rel: rest.join("/") };
}
