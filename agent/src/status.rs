//! Формат status.json, который читает скрипт VectorCraft.

use crate::time;

pub fn json(state: &str, job_id: &str, message: &str, device: &str) -> String {
    serde_json::json!({
        "format": "vectorcut.status",
        "version": 1,
        "state": state,
        "jobId": job_id,
        "message": message,
        "device": device,
        "at": time::now_local_rfc3339(),
    })
    .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_has_expected_fields() {
        let text = json("idle", "job-1", "Готов к работе", "CE6000-60");
        let v: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert_eq!(v["format"], "vectorcut.status");
        assert_eq!(v["version"], 1);
        assert_eq!(v["state"], "idle");
        assert_eq!(v["jobId"], "job-1");
        assert_eq!(v["message"], "Готов к работе");
        assert_eq!(v["device"], "CE6000-60");
        assert!(v["at"].as_str().unwrap().contains('T'));
        // Кириллица должна писаться как UTF-8, а не \u-escape.
        assert!(text.contains("Готов к работе"));
    }
}
