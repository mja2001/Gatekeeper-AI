use gatekeeper::logic::*;

fn rules() -> Rules {
    parse_rules(br#"{"min_budget":5000,"focus_topic":"AI agents, fintech","private_contact":"me@example.com"}"#).unwrap()
}

fn pitch(budget: u64, topic: &str) -> Pitch {
    Pitch { budget, topic: topic.into(), pitch: "Please email me".into(), handle: "a".into(), notify_url: None }
}

#[test]
fn needs_both_budget_and_topic() {
    assert!(matches(&rules(), &pitch(5000, "Fintech")));
    assert!(matches(&rules(), &pitch(9000, "tools for AI agents")));
    assert!(!matches(&rules(), &pitch(4999, "fintech")));
    assert!(!matches(&rules(), &pitch(9000, "gaming")));
}

#[test]
fn matches_whole_words_only() {
    let mut r = rules();
    r.focus_topic = "ai".into();
    assert!(!matches(&r, &pitch(9000, "retail")));
}

#[test]
fn rejects_empty_topic() {
    assert!(parse_rules(br#"{"min_budget":1,"focus_topic":" , ","private_contact":"x"}"#).is_err());
}
