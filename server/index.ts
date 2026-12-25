import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import express, { type Request } from "express";
import { toBaseUnits } from "@terminal3/t3n-sdk";
import { ROOT, missingEnv } from "./env.ts";
import * as gk from "./t3n.ts";
import * as store from "./store.ts";

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "16kb" }));

// Public endpoints spend the owner's credits, so cap them.
const hits = new Map<string, number[]>();
function limited(key: string, max: number) {
  const recent = (hits.get(key) ?? []).filter((t) => Date.now() - t < 3_600_000);
  if (recent.length >= max) return true;
  hits.set(key, [...recent, Date.now()]);
  return false;
}
const MAX_CREATORS = Number(process.env.MAX_CREATORS || 25);
const ONBOARD_CREDITS = Number(process.env.ONBOARD_CREDITS || 2);

let session: ReturnType<typeof gk.connect> | undefined;
const tenantSession = () =>
  (session ??= gk.connect(process.env.T3N_API_KEY!).catch((err) => {
    session = undefined;
    throw err;
  }));

const fail = (where: string, err: unknown) => console.error(where, err instanceof Error ? err.message : "failed");
const notConnected = () => ({ error: `Not connected to Terminal 3 yet. Missing: ${missingEnv().join(", ")}` });
const pending = new Set<string>();
const HANDLE = /^[a-z0-9-]{3,30}$/;
const ip = (req: Request) => req.ip ?? "unknown";

app.get("/api/status", (_req, res) => {
  res.json({ ready: missingEnv().length === 0, missing: missingEnv() });
});

app.get("/api/stats", (_req, res) => {
  res.json(store.stats());
});

app.get("/api/creators/:handle", (req, res) => {
  res.status(store.creator(req.params.handle) ? 200 : 404).json({});
});

app.post("/api/creators", async (req, res) => {
  const { handle, minBudget, focusTopic, privateContact } = req.body ?? {};
  if (typeof handle !== "string" || !HANDLE.test(handle)) {
    return void res.status(400).json({ error: "Handle: 3-30 lowercase letters, numbers or dashes." });
  }
  if (!Number.isSafeInteger(minBudget) || minBudget < 0) {
    return void res.status(400).json({ error: "Minimum budget must be a whole number." });
  }
  const text = (v: unknown) => typeof v === "string" && /[\p{L}\p{N}]/u.test(v) && v.length <= 200;
  if (!text(focusTopic) || !text(privateContact)) {
    return void res.status(400).json({ error: "Add a focus topic and a private contact (200 characters at most)." });
  }
  if (missingEnv().length) return void res.status(503).json(notConnected());
  if (store.creator(handle) || pending.has(handle)) return void res.status(409).json({ error: "That handle is taken." });
  if (store.creatorCount() + pending.size >= MAX_CREATORS || limited(`create:${ip(req)}`, 3)) {
    return void res.status(429).json({ error: "Too many gatekeepers created. Try again later." });
  }
  pending.add(handle);
  try {
    const tenant = await tenantSession();
    const name = gk.contractName(tenant.did);
    // A fresh wallet per creator. The key is dropped after onboarding and never stored.
    const owner = await gk.connect(`0x${randomBytes(32).toString("hex")}`);
    await tenant.t3n.addOrganisationMember(process.env.ORG_DID!, owner.did);
    await tenant.t3n.fundAgent(owner.did, toBaseUnits(ONBOARD_CREDITS));
    await gk.sealRules(owner.t3n, name, {
      min_budget: minBudget,
      focus_topic: focusTopic,
      private_contact: privateContact,
    });
    await gk.grantEvaluate(owner.t3n, name);
    store.addCreator(handle, owner.did);
    res.status(201).json({ handle, did: owner.did, path: `/u/${handle}` });
  } catch (err) {
    fail("onboarding", err);
    res.status(502).json({ error: "Terminal 3 could not create your gatekeeper. Try again." });
  } finally {
    pending.delete(handle);
  }
});

app.post("/api/creators/:handle/pitches", async (req, res) => {
  const { handle } = req.params;
  const { budget, topic, pitch } = req.body ?? {};
  if (!Number.isSafeInteger(budget) || budget < 0 || typeof topic !== "string" || typeof pitch !== "string" ||
      !topic.trim() || topic.length > 200 || !pitch.trim() || pitch.length > 2000) {
    return void res.status(400).json({ error: "Add a topic, a whole-number budget and a pitch." });
  }
  if (missingEnv().length) return void res.status(503).json(notConnected());
  const owner = store.creator(handle);
  if (!owner) return void res.status(404).json({ error: "No gatekeeper with that handle." });
  // Also slows anyone guessing the minimum budget by trial and error.
  if (limited(`pitch:${ip(req)}:${handle}`, 5) || limited(`pitch:${handle}`, 50)) {
    return void res.status(429).json({ error: "Pitch limit reached. Try again in an hour." });
  }
  try {
    const tenant = await tenantSession(); // attested handshake, or this throws
    const verdict = await gk.evaluateAsAgent(gk.contractName(tenant.did), owner.did, { budget, topic, pitch, handle });
    store.addEvent(verdict.matched, true);
    res.json({ matched: verdict.matched, reason: verdict.reason, attestationVerified: true });
  } catch (err) {
    fail("evaluation", err);
    res.status(502).json({ error: "The enclave could not evaluate this pitch. Try again." });
  }
});

const dist = `${ROOT}web/dist`;
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api/")) return next();
    res.sendFile(`${dist}/index.html`);
  });
}

const port = Number(process.env.PORT || 3001);
app.listen(port, "0.0.0.0", () => console.log(`Gatekeeper API on ${port}. Missing: ${missingEnv().join(", ") || "nothing"}`));
