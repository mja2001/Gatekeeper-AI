//! Rule validation and matching. No host calls, so it runs under `cargo test`.
use alloc::string::String;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug)]
#[serde(deny_unknown_fields)]
pub struct Rules {
    pub min_budget: u64,
    /// Comma-separated keywords, for example "ai agents, fintech".
    pub focus_topic: String,
    pub private_contact: String,
}

#[derive(Deserialize, Debug)]
#[serde(deny_unknown_fields)]
pub struct Pitch {
    pub budget: u64,
    pub topic: String,
    pub pitch: String,
    pub handle: String,
    #[serde(default)]
    pub notify_url: Option<String>,
}

pub fn parse_rules(bytes: &[u8]) -> Result<Rules, &'static str> {
    let rules: Rules = serde_json::from_slice(bytes).map_err(|_| "invalid rules")?;
    if keywords(&rules.focus_topic).next().is_none() {
        return Err("focus_topic is empty");
    }
    if rules.private_contact.trim().is_empty() || rules.private_contact.len() > 200 {
        return Err("private_contact must be 1-200 bytes");
    }
    Ok(rules)
}

pub fn parse_pitch(bytes: &[u8]) -> Result<Pitch, &'static str> {
    let p: Pitch = serde_json::from_slice(bytes).map_err(|_| "invalid pitch")?;
    if p.pitch.len() > 4000 || p.topic.len() > 200 {
        return Err("pitch is too long");
    }
    Ok(p)
}

fn words(text: &str) -> String {
    let mut out = String::from(" ");
    for word in text.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()) {
        out.push_str(&word.to_lowercase());
        out.push(' ');
    }
    out
}

fn keywords(focus: &str) -> impl Iterator<Item = String> + '_ {
    focus.split(',').map(words).filter(|k| k.len() > 1)
}

/// Whole-word match: "ai" does not match "email".
pub fn matches(rules: &Rules, pitch: &Pitch) -> bool {
    let topic = words(&pitch.topic);
    let body = words(&pitch.pitch);
    pitch.budget >= rules.min_budget
        && keywords(&rules.focus_topic).any(|k| topic.contains(&k) || body.contains(&k))
}

/// One reason for every miss, so a visitor can't tell which rule failed.
pub fn reason(matched: bool) -> &'static str {
    if matched {
        "Your pitch meets this creator's criteria."
    } else {
        "Your pitch doesn't meet this creator's criteria."
    }
}
