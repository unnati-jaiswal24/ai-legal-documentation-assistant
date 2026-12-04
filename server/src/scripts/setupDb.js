import "dotenv/config";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Never rerun the historical SQL dump: it drops tables and predates snapshots/pins.
// Deploy tracked additive migrations, then use the existing idempotent dev seed.
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const serverDir = fileURLToPath(new URL("../../", import.meta.url));
const commands = [
  [fileURLToPath(new URL("../../node_modules/prisma/build/index.js", import.meta.url)), "migrate", "deploy"],
  [fileURLToPath(new URL("../../prisma/seed.js", import.meta.url))],
];
for (const args of commands) {
  const result = spawnSync(process.execPath, args, { cwd: serverDir, env: process.env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.exitCode = result.status || 1;
    break;
  }
}
