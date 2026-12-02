import { Plugin } from "obsidian";
import { mountDocsMirror, type DocsMirrorController } from "./vendor/kit-app/docs-mirror";

/** Alles Fachliche liegt im Kit (`obsidian-kit` `src/apps/docs-mirror/`, vendort unter `src/vendor/kit-app/`); dieses Plugin ruft nur den Einstieg. */
export default class DocsMirrorPlugin extends Plugin {
  /** Zustand und Abläufe; der GUI-Smoke und die README-Bilder lesen sie über `app.plugins.plugins["docs-mirror"].controller`. */
  controller!: DocsMirrorController;

  async onload(): Promise<void> {
    this.controller = await mountDocsMirror(this);
  }
}
