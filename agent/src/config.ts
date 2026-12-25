import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Profile } from "./profile.ts";

const path = (name: string) => fileURLToPath(new URL(`../${name}`, import.meta.url));

export function loadApiKey(): string {
  if (existsSync(path(".env"))) process.loadEnvFile(path(".env"));
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) throw new Error("Add SARVAM_API_KEY to agent/.env first (see .env.example)");
  return key;
}

/** Uses your private details if present, otherwise the made-up example. */
export function loadProfile(): Profile {
  const own = path(".data/profile.json");
  return JSON.parse(readFileSync(existsSync(own) ? own : path("profile.example.json"), "utf8")) as Profile;
}
