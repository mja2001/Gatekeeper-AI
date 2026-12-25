import {
  T3nClient,
  setEnvironment,
  loadWasmComponent,
  resolveTrustAnchor,
  eth_get_address,
  metamask_sign,
  createEthAuthInput,
  getNodeUrl,
  getContractVersion,
  fanOutGrant,
  readOnlyScopes,
  invoke,
  type BoundGrant,
} from "@terminal3/t3n-sdk";

setEnvironment("testnet");

let wasm: ReturnType<typeof loadWasmComponent> | undefined;

/** Handshake verifies the node's TEE attestation against the pinned trust anchor, or throws. */
export async function connect(key: string) {
  wasm ??= loadWasmComponent();
  const address = eth_get_address(key);
  const t3n = new T3nClient({
    trustAnchor: await resolveTrustAnchor("testnet"),
    wasmComponent: await wasm,
    handlers: { EthSign: metamask_sign(address, undefined, key) },
  });
  await t3n.handshake();
  const did = (await t3n.authenticate(createEthAuthInput(address))).value;
  return { t3n, did };
}

export const CONTRACT_TAIL = "gatekeeper";
export const MAP_TAIL = "gatekeeper-rules";
export const CONTRACT_VERSION = "0.1.0";
export const contractName = (tenantDid: string) => `z:${tenantDid.slice("did:t3n:".length)}:${CONTRACT_TAIL}`;
export const contractVersion = (name: string) => getContractVersion(getNodeUrl(), name);

export const notifyUrl = () => process.env.NOTIFY_WEBHOOK_URL || undefined;

export async function sealRules(owner: T3nClient, name: string, rules: object) {
  await owner.executeAndDecode({
    contract_id: name,
    contract_version: await contractVersion(name),
    function_name: "store",
    input: rules,
  });
}

/** The owner lets our agent call `evaluate`, and nothing else. */
export async function grantEvaluate(owner: T3nClient, name: string) {
  const url = notifyUrl();
  await owner.updateMemberDelegation(
    fanOutGrant<BoundGrant>(
      {
        grantee: process.env.AGENT_DID!,
        contract_id: name,
        scopes: url ? readOnlyScopes(["verified_contacts.email.value"]) : [],
        allowed_hosts: url ? [new URL(url).hostname] : [],
      },
      ["evaluate"],
    ),
  );
}

export type Verdict = { matched: boolean; reason: string; notified: boolean };

export async function evaluateAsAgent(
  name: string,
  ownerDid: string,
  pitch: { budget: number; topic: string; pitch: string; handle: string },
): Promise<Verdict> {
  const out = await invoke({
    baseUrl: getNodeUrl(),
    apiKey: process.env.AGENT_API_KEY!,
    request: {
      contract_id: name,
      contract_version: await contractVersion(name),
      function_name: "evaluate",
      pii_did: ownerDid,
      input: { ...pitch, notify_url: notifyUrl() },
    },
  });
  const verdict = out as unknown as Verdict;
  if (typeof verdict?.matched !== "boolean") throw new Error("unexpected contract response");
  return verdict;
}
