// vendored from obsidian-kit@0.161.1, src/apps/docs-mirror/obsidian/vault-io.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { App } from "obsidian";
import { createAdapterMirrorVault } from "../../../kit/mirror-vault";
import type { VaultPort } from "../core/types";

/** Präfix der Temp-Namen (`.dmr-tmp-N`), die der Lauf vergibt; solche Namen ohne `/` liegen im Temp-Verzeichnis. */
const TEMP_PREFIX = ".dmr-tmp-";

/** `VaultPort` über `app.vault.adapter` (nie TFile/Vault-Index): der Baustein `mirror-vault` aus code-kit, mit Konfigurationsordner, Temp-Verzeichnis und Präfix dieses Plugins.
 *  `tempDir` liegt unter `configDir`, damit die Temp-Dateien nicht im Vault-Index und nicht im Sync-Umfang stehen. Der Adapter-Messwert (`rename`, `remove`, `rmdir`) steht am Baustein. */
export function createVaultPort(app: App, tempDir: string): VaultPort {
  return createAdapterMirrorVault(app.vault.adapter, { configDir: app.vault.configDir, tempDir, tempPrefix: TEMP_PREFIX });
}
