//! Разбор `.vcjob` и `devices.json`.
//!
//! Обязательны только `payload` и `jobId`; всё остальное — по возможности.
//! Неизвестные поля игнорируются, недостающие подставляются значениями
//! по умолчанию (CE6000-60 / 0B4D:1122).

use crate::device;
use crate::log;
use crate::util;
use serde_json::Value;
use std::path::Path;

#[derive(Debug, Clone)]
pub struct Job {
    pub job_id: String,
    pub payload: String,
    pub device_name: Option<String>,
    pub vid: Option<String>,
    pub pid: Option<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct DeviceSpec {
    pub name: String,
    pub vid: Option<String>,
    pub pid: Option<String>,
}

#[derive(Debug, Clone)]
pub struct ResolvedDevice {
    pub name: String,
    pub vid: String,
    pub pid: String,
}

pub fn parse(data: &[u8]) -> Result<Job, String> {
    let data = util::strip_bom(data);
    let value: Value =
        serde_json::from_slice(data).map_err(|e| format!("некорректный JSON: {e}"))?;
    let obj = value
        .as_object()
        .ok_or_else(|| "корень задания должен быть JSON-объектом".to_string())?;

    let mut warnings = Vec::new();

    match obj.get("format") {
        Some(f) if f.as_str() == Some("vectorcut.job") => {}
        Some(f) => warnings.push(format!("неожиданный format: {f}")),
        None => warnings.push("нет поля format (ожидался vectorcut.job)".to_string()),
    }
    if let Some(version) = obj.get("version") {
        if version.as_u64() != Some(1) {
            warnings.push(format!("неожиданная version: {version}"));
        }
    }

    let job_id = match obj.get("jobId") {
        Some(Value::String(s)) if !s.trim().is_empty() => s.clone(),
        Some(Value::String(_)) => return Err("поле jobId пустое".to_string()),
        Some(Value::Number(n)) => {
            warnings.push("jobId задан числом — привожу к строке".to_string());
            n.to_string()
        }
        Some(_) => return Err("поле jobId должно быть строкой".to_string()),
        None => return Err("в задании нет обязательного поля jobId".to_string()),
    };

    let payload = match obj.get("payload") {
        Some(Value::String(s)) => s.clone(),
        Some(_) => return Err("поле payload должно быть строкой".to_string()),
        None => return Err("в задании нет обязательного поля payload".to_string()),
    };

    let device = obj.get("device").and_then(|d| d.as_object());
    let device_name = device
        .and_then(|d| d.get("name"))
        .and_then(|n| n.as_str())
        .map(|s| s.to_string());
    let vid = hex_field(device.and_then(|d| d.get("vid")), "device.vid", &mut warnings);
    let pid = hex_field(device.and_then(|d| d.get("pid")), "device.pid", &mut warnings);

    Ok(Job {
        job_id,
        payload,
        device_name,
        vid,
        pid,
        warnings,
    })
}

fn hex_field(value: Option<&Value>, field: &str, warnings: &mut Vec<String>) -> Option<String> {
    let value = value?;
    match value {
        Value::String(s) => match device::normalize_hex(s) {
            Some(normalized) => Some(normalized),
            None => {
                warnings.push(format!(
                    "{field}: «{s}» не похоже на hex VID/PID — использую значение по умолчанию"
                ));
                None
            }
        },
        Value::Number(n) => n
            .as_u64()
            .and_then(|x| u16::try_from(x).ok())
            .map(|x| format!("{x:04X}")),
        Value::Null => None,
        _ => {
            warnings.push(format!("{field} должен быть строкой hex"));
            None
        }
    }
}

fn hex_simple(value: &Value) -> Option<String> {
    match value {
        Value::String(s) => device::normalize_hex(s),
        Value::Number(n) => n
            .as_u64()
            .and_then(|x| u16::try_from(x).ok())
            .map(|x| format!("{x:04X}")),
        _ => None,
    }
}

pub fn load_devices(session_dir: &Path) -> Vec<DeviceSpec> {
    let path = session_dir.join("devices.json");
    let data = match std::fs::read(&path) {
        Ok(data) => data,
        Err(_) => return Vec::new(),
    };
    let value: Value = match serde_json::from_slice(util::strip_bom(&data)) {
        Ok(v) => v,
        Err(e) => {
            log::warn(&format!("{}: devices.json не разобран: {e}", path.display()));
            return Vec::new();
        }
    };
    let mut out = Vec::new();
    if let Some(list) = value.get("devices").and_then(|d| d.as_array()) {
        for entry in list {
            let name = entry
                .get("name")
                .and_then(|n| n.as_str())
                .unwrap_or("CE6000-60")
                .to_string();
            out.push(DeviceSpec {
                name,
                vid: entry.get("vid").and_then(hex_simple),
                pid: entry.get("pid").and_then(hex_simple),
            });
        }
    }
    out
}

pub fn resolve_device(job: &Job, specs: &[DeviceSpec]) -> ResolvedDevice {
    let name = job
        .device_name
        .clone()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| specs.first().map(|s| s.name.clone()))
        .unwrap_or_else(|| "CE6000-60".to_string());

    let spec = specs
        .iter()
        .find(|s| s.name.eq_ignore_ascii_case(&name))
        .or_else(|| specs.first());

    let vid = job
        .vid
        .clone()
        .or_else(|| spec.and_then(|s| s.vid.clone()))
        .unwrap_or_else(|| "0B4D".to_string());
    let pid = job
        .pid
        .clone()
        .or_else(|| spec.and_then(|s| s.pid.clone()))
        .unwrap_or_else(|| "1122".to_string());

    ResolvedDevice {
        name,
        vid,
        pid,
    }
}

pub fn default_devices_json() -> String {
    serde_json::json!({
        "format": "vectorcut.devices",
        "version": 1,
        "devices": [
            {
                "name": "CE6000-60",
                "protocol": "gpgl",
                "vid": "0B4D",
                "pid": "1122",
                "stepMm": 0.1,
                "maxSpeedCms": 60,
                "maxForce": 38,
                "maxAccel": 3,
                "widthMm": 603
            }
        ]
    })
    .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn minimal_job_parses() {
        let job = parse(br#"{"payload":"FG","jobId":"A-1"}"#).unwrap();
        assert_eq!(job.job_id, "A-1");
        assert_eq!(job.payload, "FG");
        assert!(job.vid.is_none());
        assert!(!job.warnings.is_empty(), "должно быть предупреждение о format");
    }

    #[test]
    fn missing_payload_is_error() {
        let err = parse(br#"{"jobId":"A-1"}"#).unwrap_err();
        assert!(err.contains("payload"), "{err}");
    }

    #[test]
    fn missing_job_id_is_error() {
        let err = parse(br#"{"payload":"FG"}"#).unwrap_err();
        assert!(err.contains("jobId"), "{err}");
    }

    #[test]
    fn unknown_fields_are_ignored() {
        let job = parse(
            br#"{"format":"vectorcut.job","version":1,"jobId":"1","payload":"",
                "weird":{"x":1},"media":{"widthMm":603}}"#,
        )
        .unwrap();
        assert_eq!(job.payload, "");
        assert!(job.warnings.is_empty(), "{:?}", job.warnings);
    }

    #[test]
    fn vid_pid_are_normalized() {
        let job = parse(
            br#"{"jobId":"1","payload":"FG",
                "device":{"name":"CE6000-60","vid":"b4d","pid":"0x1122"}}"#,
        )
        .unwrap();
        assert_eq!(job.vid.as_deref(), Some("0B4D"));
        assert_eq!(job.pid.as_deref(), Some("1122"));
        assert_eq!(job.device_name.as_deref(), Some("CE6000-60"));
    }

    #[test]
    fn bad_hex_falls_back_to_none() {
        let job = parse(
            br#"{"jobId":"1","payload":"FG","device":{"vid":"ZZZZ","pid":"1122"}}"#,
        )
        .unwrap();
        assert!(job.vid.is_none());
        assert!(job
            .warnings
            .iter()
            .any(|w| w.contains("device.vid") && w.contains("hex")));
    }

    #[test]
    fn numeric_job_id_is_accepted() {
        let job = parse(br#"{"jobId":42,"payload":"FG"}"#).unwrap();
        assert_eq!(job.job_id, "42");
    }

    #[test]
    fn default_devices_json_shape() {
        let text = default_devices_json();
        let v: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(v["format"], "vectorcut.devices");
        assert_eq!(v["devices"][0]["vid"], "0B4D");
        assert_eq!(v["devices"][0]["pid"], "1122");
        assert_eq!(v["devices"][0]["stepMm"], 0.1);
    }

    #[test]
    fn unresolved_device_uses_defaults() {
        let job = parse(br#"{"jobId":"1","payload":"FG"}"#).unwrap();
        let dev = resolve_device(&job, &[]);
        assert_eq!(dev.name, "CE6000-60");
        assert_eq!(dev.vid, "0B4D");
        assert_eq!(dev.pid, "1122");
    }
}
