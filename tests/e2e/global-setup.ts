import { rmSync } from "node:fs";
import path from "node:path";

/** Start every e2e run from an empty embedded database (auto-migrated and re-seeded on first request). */
export default function globalSetup() {
  rmSync(path.resolve(__dirname, "../../.data/e2e"), { recursive: true, force: true });
}
