import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { ROOT } from "./env.ts";

export type Event = { id: string; at: string; matched: boolean; attestationVerified: boolean; prev: string; hash: string };
type Data = { creators: Record<string, { did: string; at: string }>; events: Event[] };

const DIR = process.env.DATA_DIR || `${ROOT}data`;
const FILE = `${DIR}/store.json`;
const data: Data = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { creators: {}, events: [] };

function save() {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(`${FILE}.tmp`, JSON.stringify(data));
  renameSync(`${FILE}.tmp`, FILE);
}

export const creator = (handle: string) => (Object.hasOwn(data.creators, handle) ? data.creators[handle] : undefined);
export const creatorCount = () => Object.keys(data.creators).length;

export function addCreator(handle: string, did: string) {
  data.creators[handle] = { did, at: new Date().toISOString() };
  save();
}

/** Events hold no handle, DID or pitch. Each hashes the one before, so edits show. */
export function addEvent(matched: boolean, attestationVerified: boolean) {
  const prev = data.events.at(-1)?.hash ?? "";
  const event = { id: randomUUID(), at: new Date().toISOString(), matched, attestationVerified, prev };
  data.events.push({ ...event, hash: createHash("sha256").update(JSON.stringify(event)).digest("hex") });
  save();
}

export function stats() {
  const matched = data.events.filter((e) => e.matched).length;
  return {
    identities: new Set(Object.values(data.creators).map((c) => c.did)).size,
    evaluations: data.events.length,
    matched,
    blocked: data.events.length - matched,
    recent: data.events.slice(-15).reverse(),
  };
}
