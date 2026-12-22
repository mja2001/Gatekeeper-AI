I am building Gatekeeper AI inside this repo (Gatekeeper-AI) for the Terminal 3 Build+Scale Agent Micro Grant.
First, read https://docs.terminal3.io/llms.txt and follow the Get Started guide at https://docs.terminal3.io/developers/adk/ (add .md to any page URL for Markdown).

CRITICAL RULES:
- Never ask for, print, or commit T3N_API_KEY or AGENT_API_KEY. Read them only from .env (already gitignored).
- Save ORG_DID, AGENT_DID, AGENT_API_KEY, and CONTRACT_ID in .env so we NEVER create an organisation, fund the agent, or register the contract twice (reuse myOrgs() if an org already exists—contract registration costs ~3,000 credits!).
- Keep @terminal3/t3n-sdk strictly in server/ (Node 22+ ESM with tsx). Never bundle it in Vite/Next client code.

Step A — Verify & Connect:
1. Check Node 22+, git, Rust + target wasm32-wasip2, and reachability of cn-api.sg.testnet.t3n.terminal3.io.
2. Scaffold server/ with latest @terminal3/t3n-sdk and tsx, then run server/quickstart.ts following:
   - get-started/quickstart ("I'll write the code myself")
   - get-started/prerequisites/set-up-dev-env
   - get-started/create-organisation (create org + fund agent 5 credits)
   - get-started/walkthrough/: what-is-z-namespace, write-contract, build-contract, register-contract, invoke-contract, test
   (All under https://docs.terminal3.io/developers/adk/)

Step B — Build Gatekeeper AI MVP:
Once Step A confirms our contract runs inside the TEE enclave, adapt the contract + server + a clean 3-page React Vite UI (web/):
1. "/" — 1-Click Gatekeeper Creator: onboards each user with a unique did:t3n (ephemeral wallet or MetaMask via T3nClient.authenticate()), seals their private rules (minBudget, focusTopic, privateContact) into a tenant KV map, and generates a shareable /u/:handle link.
2. "/u/:handle" — Public Pitch Evaluator: visitor enters a pitch + proposed budget/topic; server runs the WASM TEE contract (executeAndDecode) and returns ONLY { matched, reason, attestationVerified } without ever revealing raw private rules. On match, trigger confidential notification using http-with-placeholders ({{profile.contact}}).
3. "/analytics" — Live Public Traction Dashboard: displays total unique did:t3n identities onboarded, total TEE evaluations executed, match vs. block rate, and verifiable recent events (zero PII).

Report back after Step A with our tenant DID, org DID, agent DID, contract ID, and remaining credit balance before moving to Step B.
