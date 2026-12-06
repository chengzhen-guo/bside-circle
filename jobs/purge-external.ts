/** Purge expired / revoked external cache rows. Schedule via cron in deployment. */
import { getDbForScripts } from "@/scripts/db";
import { purgeExternalCache } from "@/src/connectors/gateway";

getDbForScripts()
  .then((db) => purgeExternalCache(db))
  .then(() => {
    console.log("external cache purged");
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
