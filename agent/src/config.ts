import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Profile } from "./profile.ts";

const path = (name: string) => fileURLToPath(new URL(`../${name}`, import.meta.url));

export function loadApiKey(): string {
  // In a container the key comes from environment variables; .env is only for local runs.
  if (existsSync(path(".env"))) process.loadEnvFile(path(".env"));
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) throw new Error("Set SARVAM_API_KEY in the environment or in agent/.env (see .env.example)");
  return key;
}

/**
 * Uses your private details if present, otherwise the made-up example.
 * On a shared deployment pass `shared = true`, which never reads the owner's private profile.
 */
export function loadProfile(shared = false): Profile {
  const own = path(".data/profile.json");
  const file = shared || !existsSync(own) ? path("profile.example.json") : own;
  return JSON.parse(readFileSync(file, "utf8")) as Profile;
}
