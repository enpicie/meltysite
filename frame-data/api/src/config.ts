/**
 * Environment settings, shared by the Lambda and the local dev server.
 *
 *   TABLE_NAME            default MBAACC-Frame-Data (frame data)
 *   TABLE_REGION          default us-east-2 (where the table lives, whatever region runs the function)
 *   CURRENT_CODLE_STATS_TABLE  Current Codle's stats table (Terraform creates it in the function's
 *                         own region and sets this); no default: unset, /current-codle-stats answers 500
 *   ALLOWED_ORIGINS       comma-separated origins allowed to read the API from a browser; "*" for any.
 *                         Default "*" (the data is public; set it to the site's origin in production)
 *   CACHE_MAX_AGE         Cache-Control max-age in seconds, default 300
 *   MEMORY_CACHE_SECONDS  how long a warm Lambda reuses its last table read, default 60
 */
export interface ApiConfig {
  tableName: string;
  tableRegion: string;
  allowedOrigins: string[];
  maxAgeSeconds: number;
  memoryCacheMs: number;
}

export const DEFAULT_TABLE = "MBAACC-Frame-Data";
export const DEFAULT_REGION = "us-east-2";

function seconds(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) throw new Error(`${name} must be a whole number of seconds, got "${raw}"`);
  return value;
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const origins = (env.ALLOWED_ORIGINS ?? "*")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return {
    tableName: env.TABLE_NAME?.trim() || DEFAULT_TABLE,
    tableRegion: env.TABLE_REGION?.trim() || DEFAULT_REGION,
    allowedOrigins: origins.length ? origins : ["*"],
    maxAgeSeconds: seconds(env, "CACHE_MAX_AGE", 300),
    memoryCacheMs: seconds(env, "MEMORY_CACHE_SECONDS", 60) * 1000,
  };
}

/**
 * Current Codle's stats table: its name (CURRENT_CODLE_STATS_TABLE, "" when unset) and its region,
 * the function's own (AWS_REGION, which Lambda sets), since Terraform creates it beside the function.
 */
export function tallyTableFromEnv(env: NodeJS.ProcessEnv = process.env): { tableName: string; region: string } {
  return { tableName: env.CURRENT_CODLE_STATS_TABLE?.trim() ?? "", region: env.AWS_REGION?.trim() || DEFAULT_REGION };
}
