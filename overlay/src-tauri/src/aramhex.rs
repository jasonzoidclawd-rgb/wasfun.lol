//! Private test switch, compiled only with `--features aramhex-test` and never
//! in a release: aramhex's public dataset is CC BY-NC (no commercial use), so
//! it may only be tried on Jason's own machine. `scripts/aramhex_local_rates.py`
//! turns it into `aramhex-rates.json` in the app's data folder; when that file
//! has the champion, its augment numbers replace the site's wholesale (never
//! row by row), and the site's builds and live augment names stay.

use std::path::Path;

/// The fields the local file replaces; everything else stays the site's.
const REPLACED: [&str; 7] = [
    "provider",
    "patch",
    "dataDate",
    "augments",
    "championWr",
    "baselines",
    "pool",
];

/// `body` with the champion's aramhex numbers from `file` swapped in, or
/// `body` unchanged when the file or the champion is missing.
pub fn overlay(body: serde_json::Value, file: &Path, champion: &str) -> serde_json::Value {
    let Ok(text) = std::fs::read_to_string(file) else {
        return body;
    };
    let Ok(local) = serde_json::from_str::<serde_json::Value>(&text) else {
        return body;
    };
    merge(body, &local, champion)
}

fn merge(mut body: serde_json::Value, local: &serde_json::Value, champion: &str) -> serde_json::Value {
    let Some(entry) = local.pointer(&format!("/champions/{}", champion)) else {
        return body;
    };
    let Some(target) = body.as_object_mut() else {
        return body;
    };
    for key in REPLACED {
        let value = entry.get(key).or_else(|| local.get(key));
        if let Some(value) = value {
            target.insert(key.to_string(), value.clone());
        }
    }
    body
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn swaps_the_numbers_and_keeps_builds() {
        let body = json!({ "champion": "garen", "provider": "aramkit", "augments": { "deft": { "wr": 47.1 } }, "builds": { "families": [] } });
        let local = json!({ "provider": "aramhex", "patch": "26.21", "champions": { "garen": { "augments": { "tank-engine": { "wr": 55.0 } }, "championWr": 51.0 } } });
        let merged = merge(body, &local, "garen");
        assert_eq!(merged["provider"], "aramhex");
        assert_eq!(merged["patch"], "26.21");
        assert_eq!(merged["augments"], json!({ "tank-engine": { "wr": 55.0 } }));
        assert_eq!(merged["championWr"], 51.0);
        assert_eq!(merged["builds"], json!({ "families": [] }));
    }

    #[test]
    fn leaves_the_site_answer_for_a_champion_it_lacks() {
        let body = json!({ "champion": "teemo", "provider": "aramkit" });
        let local = json!({ "provider": "aramhex", "champions": {} });
        assert_eq!(merge(body.clone(), &local, "teemo"), body);
    }
}
