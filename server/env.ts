import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ENV_FILE = `${ROOT}.env`;

// Variables already in the environment win over .env.
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

/** Persist a value to .env (gitignored) the moment it exists. Never logs it. */
export function saveEnv(name: string, value: string) {
  const lines = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8").split("\n") : [];
  const kept = lines.filter((l) => l && !l.startsWith(`${name}=`));
  writeFileSync(ENV_FILE, [...kept, `${name}=${value}`, ""].join("\n"), { mode: 0o600 });
  process.env[name] = value;
}

export const REQUIRED = ["T3N_API_KEY", "ORG_DID", "AGENT_DID", "AGENT_API_KEY", "CONTRACT_ID"];
export const missingEnv = () => REQUIRED.filter((name) => !process.env[name]);
