// Log signatures adapted from maluramichael/poe2overlay src/log.rs (MIT).
// See third_party/poe2overlay-LICENSE.txt. Parsing and attribution are stricter here.
use regex::Regex;
use serde::Serialize;
use std::sync::LazyLock;

static PREFIX: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(\d{4}/\d{2}/\d{2} \d{2}:\d{2}:\d{2}).*?\[(?:INFO|DEBUG) Client \d+\] (.*)$")
        .unwrap()
});
static LEVEL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(.+) \(([^)]+)\) is now level (\d+)\.?$").unwrap());
static AREA: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"^Generating level (\d+) area "([^"]+)""#).unwrap());

#[derive(Debug, Serialize, PartialEq)]
pub struct Event {
    pub schema_version: u8,
    pub logged_at: String,
    #[serde(flatten)]
    pub data: Kind,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Kind {
    SceneReset {},
    Zone {
        zone: String,
    },
    Area {
        area_id: String,
        area_level: u32,
    },
    Level {
        character: String,
        class: String,
        level: u32,
    },
    Reward {
        character: Option<String>,
        text: String,
    },
    Death {
        character: String,
    },
}

pub fn parse(line: &str) -> Option<Event> {
    let caps = PREFIX.captures(line.trim_end())?;
    let payload = caps.get(2)?.as_str();
    let data = if let Some(name) = payload
        .strip_prefix("[SCENE] Set Source [")
        .and_then(|x| x.strip_suffix(']'))
    {
        if name.is_empty() {
            return None;
        }
        if matches!(name, "(null)" | "(unknown)") {
            Kind::SceneReset {}
        } else if name.starts_with('(') {
            return None;
        } else {
            Kind::Zone { zone: name.into() }
        }
    } else if let Some(c) = AREA.captures(payload) {
        Kind::Area {
            area_id: c[2].into(),
            area_level: c[1].parse().ok()?,
        }
    } else {
        // Never treat a player's chat text as a system message.
        let msg = payload.strip_prefix(": ")?;
        if let Some(c) = LEVEL.captures(msg) {
            Kind::Level {
                character: c[1].into(),
                class: c[2].into(),
                level: c[3].parse().ok()?,
            }
        } else if let Some(zone) = msg
            .strip_prefix("You have entered ")
            .and_then(|x| x.strip_suffix('.'))
        {
            Kind::Zone { zone: zone.into() }
        } else if let Some(text) = msg.strip_prefix("You have received ") {
            Kind::Reward {
                character: None,
                text: text.into(),
            }
        } else if let Some((name, text)) = msg.split_once(" has received ") {
            Kind::Reward {
                character: Some(name.into()),
                text: text.into(),
            }
        } else if let Some(name) = msg.strip_suffix(" has been slain.") {
            Kind::Death {
                character: name.into(),
            }
        } else {
            return None;
        }
    };
    Some(Event {
        schema_version: 1,
        logged_at: caps[1].into(),
        data,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn line(text: &str) -> String {
        format!("2026/12/13 10:00:00 123 abc [INFO Client 42] {text}")
    }
    #[test]
    fn parses_zone_and_ignores_loading() {
        assert!(
            matches!(parse(&line("[SCENE] Set Source [The Riverbank]")).unwrap().data, Kind::Zone {zone} if zone == "The Riverbank")
        );
        assert!(matches!(
            parse(&line("[SCENE] Set Source [(null)]")).unwrap().data,
            Kind::SceneReset {}
        ));
        assert!(matches!(
            parse(&line("[SCENE] Set Source [(unknown)]")).unwrap().data,
            Kind::SceneReset {}
        ));
        assert!(parse(&line("#Someone: [SCENE] Set Source [Fake]")).is_none());
    }
    #[test]
    fn attributes_levels_and_rewards_without_guessing_local_character() {
        assert!(
            matches!(parse(&line(": Exile (Monk) is now level 12")).unwrap().data, Kind::Level {character,level:12,..} if character == "Exile")
        );
        assert!(matches!(
            parse(&line(": You have received 2 Passive Skill Points."))
                .unwrap()
                .data,
            Kind::Reward {
                character: None,
                ..
            }
        ));
        assert!(parse(&line("#Someone: Exile (Monk) is now level 99")).is_none());
    }
    #[test]
    fn parses_area_and_death() {
        assert!(matches!(
            parse(&line("Generating level 14 area \"G1_7\" with seed 123"))
                .unwrap()
                .data,
            Kind::Area { area_level: 14, .. }
        ));
        assert!(matches!(
            parse(&line(": Exile has been slain.")).unwrap().data,
            Kind::Death { .. }
        ));
    }
}
