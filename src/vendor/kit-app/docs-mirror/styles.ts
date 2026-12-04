// vendored from obsidian-kit@0.123.0, src/apps/docs-mirror/styles.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Das Stylesheet von Docs Mirror (Präfix `dmr-`): Seitenleiste und Einstellungs-Tab, nur Theme-Variablen, kein `!important`, kein `:has()` (UI-STANDARD §3). Das Plugin kopiert die Konstante in seine `styles.css` (Store-Artefakt),
 *  davor `STATUS_INDICATOR_CSS` des Bausteins `status-indicator`; `tests/apps/docs-mirror/styles.test.ts` hält die Regelmenge zusammen. */
export const DOCS_MIRROR_CSS = `/* Docs Mirror: Präfix dmr-, nur Theme-Variablen (UI-STANDARD §3). */

.dmr-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

/* Aktionszeile: bleibt stehen, der Körper scrollt darunter und läuft nie darunter durch. */
.dmr-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--size-4-2);
  flex: 0 0 auto;
  padding: var(--size-4-2) var(--size-4-3);
  border-bottom: 1px solid var(--background-modifier-border);
  background: var(--background-primary);
}
.dmr-actions button { flex: 1 1 auto; min-width: 0; }
.dmr-hidden { display: none; }

/* Status-Indikator: der Kit-Baustein okit-status bringt Symbol, Farbe und Dreher (STATUS_INDICATOR_CSS); hier nur Platz und Umbruch in der Seitenleiste. */
.dmr-status {
  flex-wrap: wrap;
  flex: 0 0 auto;
  padding: var(--size-4-2) var(--size-4-3);
}
/* Umbruch nur an Wortgrenzen: die Basis ist das längste Wort. Passt es nicht neben das Symbol, rutscht der Text in die
 * nächste Zeile; ein Wort bricht erst, wenn es allein breiter ist als die ganze Zeile. */
.dmr-status .okit-status-label { flex: 1 1 min-content; min-width: 0; overflow-wrap: break-word; }

.dmr-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: var(--size-4-2) var(--size-4-3) var(--size-4-4);
}

/* Empty-State */
.dmr-empty { text-align: center; padding: var(--size-4-8) var(--size-4-2); }
.dmr-empty-heading { margin: 0 0 var(--size-4-2); }
.dmr-empty-desc { color: var(--text-muted); font-size: var(--font-ui-small); }

/* Info-/Ergebnis-Karte */
.dmr-card {
  background: var(--background-secondary);
  border: 1px solid var(--background-modifier-border);
  border-radius: var(--radius-m);
  padding: var(--size-4-3);
  margin-bottom: var(--size-4-3);
}
.dmr-card-heading { margin: 0 0 var(--size-4-2); font-size: var(--font-ui-medium); }
/* Die Zeitangabe steht in der Zeile unter der Beschriftung und bricht nur an Leerzeichen; ist sie breiter als die Karte, bricht sie, statt abgeschnitten zu werden (gemessen bei 140 px Seitenleiste, 2026-10-31). */
.dmr-last-time { display: inline-block; max-width: 100%; overflow-wrap: break-word; }
.dmr-reason { color: var(--text-normal); font-size: var(--font-ui-small); margin-bottom: var(--size-4-1); }
.dmr-note { color: var(--text-muted); font-size: var(--font-ui-small); margin-bottom: var(--size-4-1); }
.dmr-error { color: var(--text-error); font-size: var(--font-ui-small); margin-bottom: var(--size-4-2); }

/* Gruppen: nativer <details> */
.dmr-group { border-top: 1px solid var(--background-modifier-border); padding: var(--size-4-1) 0; }
.dmr-group:first-of-type { margin-top: var(--size-4-2); }
.dmr-group.is-separate { margin-top: var(--size-4-3); border-top-style: dashed; }
.dmr-group-summary { cursor: pointer; padding: var(--size-4-1) 0; font-size: var(--font-ui-small); }
.dmr-hint { color: var(--text-muted); font-size: var(--font-ui-smaller); margin: var(--size-4-1) 0; }
.dmr-overwrite-bar { display: flex; gap: var(--size-4-2); margin: var(--size-4-1) 0; }
.dmr-rows { display: flex; flex-direction: column; gap: var(--size-4-1); }
.dmr-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--size-4-1) var(--size-4-2);
  font-size: var(--font-ui-smaller);
}
.dmr-row .dmr-overwrite { margin: 0; }
.dmr-path { overflow-wrap: anywhere; }
.dmr-row-note { flex: 1 1 100%; min-width: 0; color: var(--text-muted); }
/* Steht die Notiz unter einem Kästchen, beginnt sie unter dem Pfad statt unter dem Kästchen. */
.dmr-overwrite ~ .dmr-row-note { margin-left: calc(var(--checkbox-size) + var(--size-4-2)); }
.dmr-more { color: var(--text-faint); font-size: var(--font-ui-smaller); margin-top: var(--size-4-1); }

/* Zähler des letzten Laufs */
.dmr-counters { display: flex; flex-direction: column; gap: var(--size-4-1); }
.dmr-counter { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 var(--size-4-2); font-size: var(--font-ui-small); }
.dmr-counter-label { color: var(--text-muted); }

/* Einstellungen: Hinweis unter einem Feld, Form (Text) trägt, die Farbe unterstützt. */
.dmr-field-note { font-size: var(--font-ui-smaller); color: var(--text-muted); margin-top: var(--size-4-1); }
.dmr-field-note.is-error { color: var(--text-error); }
.dmr-field-note.is-warning { color: var(--text-warning); }
`;
