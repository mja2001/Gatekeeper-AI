//! `z:<tenant>:gatekeeper` — sealed rules per owner; visitors only learn match or no match.
//! Map `gatekeeper-rules`: hex(owner DID) -> rules JSON, readable only by this contract.
extern crate alloc;

pub mod logic;

#[cfg(target_arch = "wasm32")]
mod guest {
    use alloc::{format, string::String, string::ToString, vec, vec::Vec};
    use serde_json::json;

    use super::logic;

    wit_bindgen::generate!({ world: "gatekeeper", path: "wit", generate_all });

    use exports::z::gatekeeper::contracts::{GenericInput, Guest};
    use host::interfaces::{http_with_placeholders as hwp, kv_store, logging};
    use host::tenant::tenant_context;

    fn rules_map() -> String {
        format!("z:{}:gatekeeper-rules", hex::encode(tenant_context::tenant_did()))
    }

    fn owner_key() -> Result<Vec<u8>, String> {
        let did = tenant_context::calling_user_did().ok_or("no calling user")?;
        Ok(hex::encode(did).into_bytes())
    }

    /// The host fills the placeholder from the owner's profile; the contract never sees it.
    fn notify(url: &str, handle: &str) -> bool {
        let body = json!({
            "to": "{{profile.verified_contacts.email.value}}",
            "text": format!("A pitch matched your Gatekeeper /u/{handle}"),
        });
        let sent = hwp::call(&hwp::Request {
            method: hwp::Verb::Post,
            url: url.to_string(),
            headers: Some(vec![("Content-Type".to_string(), "application/json".to_string())]),
            payload: serde_json::to_vec(&body).ok(),
        });
        matches!(sent, Ok(r) if (200..300).contains(&r.code))
    }

    struct Component;

    impl Guest for Component {
        fn store(req: GenericInput) -> Result<Vec<u8>, String> {
            if tenant_context::is_delegated() {
                return Err("only the owner can set rules".to_string());
            }
            let rules = logic::parse_rules(req.input.as_deref().ok_or("missing input")?)?;
            let bytes = serde_json::to_vec(&rules).map_err(|e| e.to_string())?;
            kv_store::put(&rules_map(), &owner_key()?, &bytes)?;
            logging::info("store: rules sealed")?;
            serde_json::to_vec(&json!({ "stored": true })).map_err(|e| e.to_string())
        }

        fn evaluate(req: GenericInput) -> Result<Vec<u8>, String> {
            let pitch = logic::parse_pitch(req.input.as_deref().ok_or("missing input")?)?;
            let bytes = kv_store::get(&rules_map(), &owner_key()?)?.ok_or("no rules for this owner")?;
            let rules = logic::parse_rules(&bytes)?;
            let matched = logic::matches(&rules, &pitch);
            let notified = match pitch.notify_url.as_deref() {
                Some(url) if matched => notify(url, &pitch.handle),
                _ => false,
            };
            serde_json::to_vec(&json!({
                "matched": matched,
                "reason": logic::reason(matched),
                "notified": notified,
                "custom": { "gate_op": "evaluate", "matched": matched.to_string() },
            }))
            .map_err(|e| e.to_string())
        }
    }

    export!(Component);
}
