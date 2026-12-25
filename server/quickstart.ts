// Step A. Safe to re-run: every paid or one-off step is skipped once its value is in .env.
import { readFile } from "node:fs/promises";
import { TenantClient, getNodeUrl, toBaseUnits, formatTokens, createOrgDataClientFromSession } from "@terminal3/t3n-sdk";
import { ROOT, saveEnv } from "./env.ts";
import * as gk from "./t3n.ts";

if (!process.env.T3N_API_KEY) {
  console.error("T3N_API_KEY is missing. Put it in .env (see .env.example), then re-run.");
  process.exit(1);
}

const { t3n, did: tenantDid } = await gk.connect(process.env.T3N_API_KEY);
console.log("Tenant DID:", tenantDid);
const tenant = new TenantClient({ t3n, baseUrl: getNodeUrl(), tenantDid });
await tenant.tenant.me();
const balance = async () => formatTokens((await t3n.getBalance()).available);
console.log("Balance:", await balance());

let orgDid = process.env.ORG_DID;
if (!orgDid) {
  orgDid = (await t3n.myOrgs())[0]?.value ?? (await t3n.createOrganisation("Gatekeeper AI")).value;
  saveEnv("ORG_DID", orgDid);
}
console.log("Org DID:", orgDid);

if (!process.env.AGENT_DID || !process.env.AGENT_API_KEY) {
  const { agents } = await createOrgDataClientFromSession(t3n, getNodeUrl()).listAgents({ orgDid });
  if (agents.some((a) => a.name === "Gatekeeper Agent")) {
    throw new Error("A Gatekeeper Agent already exists but its key isn't in .env. Restore AGENT_DID and AGENT_API_KEY.");
  }
  const agent = await t3n.createAgent(orgDid, "Gatekeeper Agent");
  saveEnv("AGENT_DID", agent.agentDid.value);
  saveEnv("AGENT_API_KEY", agent.apiKey);
}
console.log("Agent DID:", process.env.AGENT_DID);

if (!process.env.AGENT_FUNDED) {
  await t3n.fundAgent(process.env.AGENT_DID!, toBaseUnits(5));
  saveEnv("AGENT_FUNDED", "5");
}

const name = gk.contractName(tenantDid);
if (!process.env.CONTRACT_ID) {
  const registered = await gk.contractVersion(name).catch(() => undefined);
  if (registered) {
    throw new Error(`${name} ${registered} is already registered. Restore CONTRACT_ID in .env instead of paying again.`);
  }
  const wasm = await readFile(`${ROOT}contract/target/wasm32-wasip2/release/gatekeeper.wasm`);
  const result = await tenant.contracts.register({ tail: gk.CONTRACT_TAIL, version: gk.CONTRACT_VERSION, wasm });
  saveEnv("CONTRACT_ID", String(result.contract_id));
}
console.log("Contract ID:", process.env.CONTRACT_ID);

const only = [Number(process.env.CONTRACT_ID)];
const acl = { writers: { only }, readers: { only } };
try {
  await tenant.maps.create({ tail: gk.MAP_TAIL, visibility: "private", ...acl });
} catch (err) {
  if (!/already.?exists/i.test(String(err))) throw err;
  await tenant.maps.update(gk.MAP_TAIL, acl);
}

// Prove it runs in the enclave: seal test rules as ourselves, then ask as the agent.
await gk.sealRules(t3n, name, { min_budget: 1000, focus_topic: "fintech", private_contact: "test@example.com" });
await gk.grantEvaluate(t3n, name);
const pitch = { topic: "fintech", pitch: "smoke test", handle: "smoke" };
const yes = await gk.evaluateAsAgent(name, tenantDid, { ...pitch, budget: 2000 });
const no = await gk.evaluateAsAgent(name, tenantDid, { ...pitch, budget: 1 });
console.log("Enclave check:", yes.matched && !no.matched ? "passed" : "FAILED", { yes: yes.matched, no: no.matched });
console.log("Remaining balance:", await balance());
process.exit(yes.matched && !no.matched ? 0 : 1);
