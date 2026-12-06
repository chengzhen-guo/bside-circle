/** Delete the local PGlite data directory. Demo data is re-seeded on next `pnpm dev`. */
import { rmSync } from "node:fs";
if (process.env.DATABASE_URL) throw new Error("reset only applies to the local PGlite directory");
const dir = process.env.PGLITE_DIR ?? ".data/pglite";
rmSync(dir, { recursive: true, force: true });
console.log(`Removed ${dir}`);
