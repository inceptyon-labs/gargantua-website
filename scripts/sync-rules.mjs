// Copies the rule inventory the app actually ships (its rules-sync manifest)
// into src/data/rules.json so the site's numbers and commit link stay real.
// Usage: node scripts/sync-rules.mjs [path/to/rules-sync.json]
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const manifestPath =
  process.argv[2] ??
  join(homedir(), "Development/gargantua/Sources/GargantuaCore/Resources/rules-sync.json");
const m = JSON.parse(readFileSync(manifestPath, "utf8"));
const c = m.bundledRuleCounts;

const out = {
  repo: m.upstream,
  commit: m.commit,
  shortCommit: m.commit.slice(0, 7),
  syncedAt: m.syncedAt,
  cleanup: c.cleanup,
  uninstall: c.uninstall,
  command: c.command,
  total: c.cleanup + c.uninstall + c.command,
};
writeFileSync(new URL("../src/data/rules.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log(`rules.json: ${out.total} rules @ ${out.shortCommit} (synced ${out.syncedAt})`);
