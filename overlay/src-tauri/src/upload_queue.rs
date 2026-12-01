use std::io::Write;
use std::path::{Path, PathBuf};

use crate::sanitize::SafeMatchExport;
use flate2::{write::GzEncoder, Compression};
use rand::Rng;
use serde::{Deserialize, Serialize};

pub const CONTENT_TYPE: &str = "application/json";
pub const CONTENT_ENCODING: &str = "gzip";
pub const SCHEMA_VERSION_HEADER: &str = "x-mayhem-schema-version";
/// The released app version. The User-Agent cannot carry it: it is built from
/// Cargo.toml's version, which the release build leaves at 0.3.0.
pub const OVERLAY_VERSION_HEADER: &str = "x-wasfun-overlay-version";

#[derive(Clone, Debug)]
pub struct UploadQueue {
    directory: PathBuf,
}

impl UploadQueue {
    pub fn new(directory: PathBuf) -> Result<Self, String> {
        std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
        Ok(Self { directory })
    }

    pub fn enqueue_batch(&self, matches: &[SafeMatchExport]) -> Result<PathBuf, String> {
        if matches.is_empty() {
            return Err("cannot queue an empty batch".to_string());
        }
        let batch = Batch {
            schema_version: 1,
            matches,
        };
        let json = serde_json::to_vec(&batch).map_err(|error| error.to_string())?;
        let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
        encoder
            .write_all(&json)
            .map_err(|error| error.to_string())?;
        let compressed = encoder.finish().map_err(|error| error.to_string())?;
        let path = self.directory.join(format!(
            "batch-{}-{:08x}.json.gz",
            chrono::Utc::now().timestamp_millis(),
            rand::thread_rng().gen::<u32>()
        ));
        std::fs::write(&path, compressed).map_err(|error| error.to_string())?;
        self.write_retry_metadata(&path, &RetryMetadata::default())?;
        Ok(path)
    }

    pub fn queued_count(&self) -> usize {
        self.batch_paths().map(|paths| paths.len()).unwrap_or(0)
    }

    pub fn due_batches(&self, now_epoch_seconds: i64) -> Result<Vec<PathBuf>, String> {
        Ok(self
            .batch_paths()?
            .into_iter()
            .filter(|path| {
                self.read_retry_metadata(path)
                    .map(|metadata| metadata.next_attempt_epoch_seconds <= now_epoch_seconds)
                    .unwrap_or(false)
            })
            .collect())
    }

    /// Records why this attempt failed, so a stuck queue can be diagnosed from the
    /// metadata file alone (status code and server message, or the network error).
    pub fn mark_failure(
        &self,
        batch_path: &Path,
        now_epoch_seconds: i64,
        reason: &str,
    ) -> Result<(), String> {
        let mut metadata = self.read_retry_metadata(batch_path)?;
        metadata.attempts += 1;
        metadata.next_attempt_epoch_seconds =
            now_epoch_seconds + retry_delay_seconds(metadata.attempts - 1) as i64;
        metadata.last_attempt_epoch_seconds = Some(now_epoch_seconds);
        metadata.last_error = Some(truncate_reason(reason));
        self.write_retry_metadata(batch_path, &metadata)
    }

    pub fn mark_success(&self, batch_path: &Path) -> Result<(), String> {
        if batch_path.exists() {
            std::fs::remove_file(batch_path).map_err(|error| error.to_string())?;
        }
        let metadata_path = metadata_path(batch_path);
        if metadata_path.exists() {
            std::fs::remove_file(metadata_path).map_err(|error| error.to_string())?;
        }
        Ok(())
    }

    pub async fn upload_due(
        &self,
        endpoint: &str,
        device_token: &str,
        app_version: &str,
        now_epoch_seconds: i64,
    ) -> Result<UploadReport, String> {
        let client = reqwest::Client::builder()
            .user_agent(crate::USER_AGENT)
            .timeout(std::time::Duration::from_secs(15))
            .build()
            .map_err(|error| error.to_string())?;
        let mut report = UploadReport::default();
        for path in self.due_batches(now_epoch_seconds)? {
            let body = std::fs::read(&path).map_err(|error| error.to_string())?;
            let result = client
                .post(endpoint)
                .bearer_auth(device_token)
                .header(reqwest::header::CONTENT_TYPE, CONTENT_TYPE)
                .header(reqwest::header::CONTENT_ENCODING, CONTENT_ENCODING)
                .header(SCHEMA_VERSION_HEADER, "1")
                .header(OVERLAY_VERSION_HEADER, app_version)
                .body(body)
                .send()
                .await;
            let response = match result {
                Ok(response) => response,
                Err(error) => {
                    self.mark_failure(&path, now_epoch_seconds, &format!("network: {error}"))?;
                    continue;
                }
            };
            let status = response.status().as_u16();
            match upload_verdict(status) {
                UploadVerdict::Accepted => {
                    self.mark_success(&path)?;
                    report.uploaded += 1;
                }
                // The server will never take this batch; retrying only repeats the refusal.
                UploadVerdict::Rejected => self.mark_success(&path)?,
                UploadVerdict::Retry => {
                    let body = response.text().await.unwrap_or_default();
                    self.mark_failure(&path, now_epoch_seconds, &format!("HTTP {status}: {body}"))?;
                }
                // The batch stays queued; the rest would meet the same dead token.
                UploadVerdict::TokenRejected => {
                    self.mark_failure(&path, now_epoch_seconds, &format!("HTTP {status}: upload token refused"))?;
                    report.token_rejected = true;
                    break;
                }
            }
        }
        Ok(report)
    }

    fn batch_paths(&self) -> Result<Vec<PathBuf>, String> {
        let mut paths = std::fs::read_dir(&self.directory)
            .map_err(|error| error.to_string())?
            .filter_map(Result::ok)
            .map(|entry| entry.path())
            .filter(|path| {
                path.file_name()
                    .and_then(|name| name.to_str())
                    .map(|name| name.ends_with(".json.gz"))
                    .unwrap_or(false)
            })
            .collect::<Vec<_>>();
        paths.sort();
        Ok(paths)
    }

    fn read_retry_metadata(&self, batch_path: &Path) -> Result<RetryMetadata, String> {
        let path = metadata_path(batch_path);
        if !path.exists() {
            return Ok(RetryMetadata::default());
        }
        let bytes = std::fs::read(path).map_err(|error| error.to_string())?;
        // The file only times the next attempt: one cut short by a crash means
        // try now, not never.
        Ok(serde_json::from_slice(&bytes).unwrap_or_default())
    }

    fn write_retry_metadata(
        &self,
        batch_path: &Path,
        metadata: &RetryMetadata,
    ) -> Result<(), String> {
        let bytes = serde_json::to_vec(metadata).map_err(|error| error.to_string())?;
        std::fs::write(metadata_path(batch_path), bytes).map_err(|error| error.to_string())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Batch<'a> {
    schema_version: u8,
    matches: &'a [SafeMatchExport],
}

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct RetryMetadata {
    attempts: u32,
    next_attempt_epoch_seconds: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    last_attempt_epoch_seconds: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    last_error: Option<String>,
}

const MAX_REASON_CHARS: usize = 300;

fn truncate_reason(reason: &str) -> String {
    let trimmed = reason.trim();
    if trimmed.chars().count() <= MAX_REASON_CHARS {
        return trimmed.to_string();
    }
    let mut short: String = trimmed.chars().take(MAX_REASON_CHARS).collect();
    short.push('…');
    short
}

fn metadata_path(batch_path: &Path) -> PathBuf {
    PathBuf::from(format!("{}.meta.json", batch_path.display()))
}

/// What one `upload_due` pass did.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct UploadReport {
    pub uploaded: usize,
    /// The server answered 401: the saved device token is no longer valid.
    pub token_rejected: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum UploadVerdict {
    Accepted,
    /// Malformed, too large or carrying an identity field (400, 413, 422).
    Rejected,
    /// The device token was refused (401): ask for a new one, then try again.
    TokenRejected,
    /// Rate limits (429) or the server (5xx): try again later.
    Retry,
}

pub fn upload_verdict(status: u16) -> UploadVerdict {
    match status {
        200..=299 => UploadVerdict::Accepted,
        400 | 413 | 422 => UploadVerdict::Rejected,
        401 => UploadVerdict::TokenRejected,
        _ => UploadVerdict::Retry,
    }
}

pub fn retry_delay_seconds(attempt: u32) -> u64 {
    30_u64
        .saturating_mul(2_u64.saturating_pow(attempt))
        .min(21_600)
}

#[cfg(test)]
mod tests {
    use std::io::Read;

    use flate2::read::GzDecoder;
    use serde_json::Value;

    use super::*;
    use crate::sanitize::{sanitize_match, MatchCatalog, MatchSource};

    #[test]
    fn queues_a_gzip_batch_containing_only_safe_exports() {
        let temp = tempfile::tempdir().unwrap();
        let queue = UploadQueue::new(temp.path().to_path_buf()).unwrap();
        let raw: Value =
            serde_json::from_str(include_str!("../fixtures/lcu_match_mayhem.json")).unwrap();
        let safe = sanitize_match(
            &raw,
            &MatchCatalog::default(),
            MatchSource::OwnedHistory,
            None,
        )
        .unwrap();

        let batch_path = queue.enqueue_batch(&[safe]).unwrap();
        if let Ok(destination) = std::env::var("M3A_FIXTURE_PATH") {
            std::fs::copy(&batch_path, destination).unwrap();
        }
        assert_eq!(
            batch_path.extension().and_then(|value| value.to_str()),
            Some("gz")
        );

        let mut json = String::new();
        GzDecoder::new(std::fs::File::open(batch_path).unwrap())
            .read_to_string(&mut json)
            .unwrap();
        let batch: Value = serde_json::from_str(&json).unwrap();
        assert_eq!(batch["schemaVersion"], 1);
        assert_eq!(batch["matches"].as_array().unwrap().len(), 1);
        assert!(!json.contains("puuid"));
        assert!(!json.contains("summonerName"));
        assert!(!json.contains("riotId"));
    }

    #[test]
    fn only_a_refusal_for_the_batch_itself_drops_it() {
        assert_eq!(upload_verdict(200), UploadVerdict::Accepted);
        assert_eq!(upload_verdict(422), UploadVerdict::Rejected);
        assert_eq!(upload_verdict(400), UploadVerdict::Rejected);
        assert_eq!(upload_verdict(401), UploadVerdict::TokenRejected);
        assert_eq!(upload_verdict(429), UploadVerdict::Retry);
        assert_eq!(upload_verdict(503), UploadVerdict::Retry);
    }

    #[test]
    fn retry_delay_uses_bounded_exponential_backoff() {
        assert_eq!(retry_delay_seconds(0), 30);
        assert_eq!(retry_delay_seconds(1), 60);
        assert_eq!(retry_delay_seconds(5), 960);
        assert_eq!(retry_delay_seconds(20), 21_600);
    }

    #[test]
    fn failed_batches_are_not_due_until_backoff_expires() {
        let temp = tempfile::tempdir().unwrap();
        let queue = UploadQueue::new(temp.path().to_path_buf()).unwrap();
        let raw: Value =
            serde_json::from_str(include_str!("../fixtures/lcu_match_mayhem.json")).unwrap();
        let safe = sanitize_match(
            &raw,
            &MatchCatalog::default(),
            MatchSource::OwnedHistory,
            None,
        )
        .unwrap();
        let batch_path = queue.enqueue_batch(&[safe]).unwrap();

        queue
            .mark_failure(&batch_path, 1_000, "HTTP 503: unavailable")
            .unwrap();

        assert!(queue.due_batches(1_029).unwrap().is_empty());
        assert_eq!(queue.due_batches(1_030).unwrap(), vec![batch_path]);
    }

    #[test]
    fn a_failed_attempt_keeps_its_reason_and_time() {
        let temp = tempfile::tempdir().unwrap();
        let queue = UploadQueue::new(temp.path().to_path_buf()).unwrap();
        let raw: Value =
            serde_json::from_str(include_str!("../fixtures/lcu_match_mayhem.json")).unwrap();
        let safe = sanitize_match(
            &raw,
            &MatchCatalog::default(),
            MatchSource::OwnedHistory,
            None,
        )
        .unwrap();
        let batch_path = queue.enqueue_batch(&[safe]).unwrap();

        queue
            .mark_failure(
                &batch_path,
                1_000,
                "HTTP 401: {\"error\":\"unauthenticated device\"}",
            )
            .unwrap();
        queue
            .mark_failure(
                &batch_path,
                2_000,
                &format!("HTTP 500: {}", "x".repeat(1_000)),
            )
            .unwrap();

        let meta: Value =
            serde_json::from_slice(&std::fs::read(metadata_path(&batch_path)).unwrap()).unwrap();
        assert_eq!(meta["attempts"], 2);
        assert_eq!(meta["lastAttemptEpochSeconds"], 2_000);
        let last_error = meta["lastError"].as_str().unwrap();
        assert!(last_error.starts_with("HTTP 500: xxx"));
        assert_eq!(last_error.chars().count(), MAX_REASON_CHARS + 1);
    }

    #[test]
    fn metadata_written_before_reasons_existed_still_reads() {
        let temp = tempfile::tempdir().unwrap();
        let queue = UploadQueue::new(temp.path().to_path_buf()).unwrap();
        let batch_path = temp.path().join("batch-1-00000000.json.gz");
        std::fs::write(&batch_path, b"").unwrap();
        std::fs::write(
            metadata_path(&batch_path),
            br#"{"attempts":26,"nextAttemptEpochSeconds":5}"#,
        )
        .unwrap();

        assert_eq!(queue.due_batches(5).unwrap(), vec![batch_path.clone()]);
        queue
            .mark_failure(&batch_path, 10, "network: timed out")
            .unwrap();
        let meta: Value =
            serde_json::from_slice(&std::fs::read(metadata_path(&batch_path)).unwrap()).unwrap();
        assert_eq!(meta["attempts"], 27);
        assert_eq!(meta["lastError"], "network: timed out");
    }

    #[test]
    fn a_batch_with_unreadable_retry_metadata_is_sent_again_not_stuck() {
        let temp = tempfile::tempdir().unwrap();
        let queue = UploadQueue::new(temp.path().to_path_buf()).unwrap();
        let batch_path = temp.path().join("batch-1-00000000.json.gz");
        std::fs::write(&batch_path, b"").unwrap();
        // A write cut short by a crash.
        std::fs::write(metadata_path(&batch_path), br#"{"attempts":3,"nextAtt"#).unwrap();

        assert_eq!(queue.due_batches(5).unwrap(), vec![batch_path.clone()]);
        queue.mark_failure(&batch_path, 10, "network: timed out").unwrap();
        let meta: Value =
            serde_json::from_slice(&std::fs::read(metadata_path(&batch_path)).unwrap()).unwrap();
        assert_eq!(meta["attempts"], 1);
    }
}
