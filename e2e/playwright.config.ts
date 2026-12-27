import { e2eConfig } from "@antelopejs/dms/e2e";

const config = e2eConfig();
const reporters = Array.isArray(config.reporter) ? config.reporter : [];

/**
 * A shard of CI, which sets `PLAYWRIGHT_BLOB_OUTPUT_DIR`, adds the blob report
 * here: `--reporter` replaces every reporter of the config, the one that cuts
 * the shards by `test-weights.json` included.
 */
export default process.env.PLAYWRIGHT_BLOB_OUTPUT_DIR
  ? { ...config, reporter: [...reporters, ["blob"]] }
  : config;
