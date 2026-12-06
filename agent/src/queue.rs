//! Очередь заданий и жизненный цикл сессий VectorCraft.

use crate::device;
use crate::job::{self, Job, ResolvedDevice};
use crate::log;
use crate::status;
use crate::util;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

/// Файл, изменённый меньше 500 мс назад, пропускаем до следующего опроса:
/// скрипт мог ещё не закончить запись.
const SETTLE: Duration = Duration::from_millis(500);
/// Сколько опросов терпим ошибку чтения (файл занят) до отправки в failed.
const MAX_READ_RETRIES: u32 = 30;

pub fn sessions_root() -> Option<PathBuf> {
    match std::env::var_os("APPDATA") {
        Some(value) if !value.is_empty() => {
            Some(PathBuf::from(value).join("VectorCraft").join("Script Data"))
        }
        _ => None,
    }
}

/// Папки сессий: подпапки `Script Data`, содержащие маркер `vectorcut.json`.
pub fn discover_sessions(root: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let entries = match fs::read_dir(root) {
        Ok(entries) => entries,
        Err(_) => return out,
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() && path.join("vectorcut.json").is_file() {
            out.push(path);
        }
    }
    out.sort();
    out
}

#[derive(Default, Clone, Copy, Debug)]
pub struct Stats {
    pub done: usize,
    pub failed: usize,
    pub deferred: usize,
}

impl Stats {
    fn merge(&mut self, other: Stats) {
        self.done += other.done;
        self.failed += other.failed;
        self.deferred += other.deferred;
    }

    pub fn is_empty(&self) -> bool {
        self.done == 0 && self.failed == 0 && self.deferred == 0
    }
}

#[derive(PartialEq, Eq)]
struct StatusKey {
    state: String,
    job_id: String,
    message: String,
    device: String,
}

struct Session {
    dir: PathBuf,
    jobs: PathBuf,
    last_status: Option<StatusKey>,
    last_job_id: String,
    last_device: String,
    skipped: HashSet<PathBuf>,
    retries: HashMap<PathBuf, u32>,
}

impl Session {
    fn open(dir: PathBuf) -> Result<Session, String> {
        let jobs = dir.join("jobs");
        fs::create_dir_all(&jobs)
            .map_err(|e| format!("каталог заданий {}: {e}", jobs.display()))?;

        let devices = dir.join("devices.json");
        if !devices.exists() {
            util::write_atomic(&devices, job::default_devices_json().as_bytes())?;
            log::info(&format!(
                "{}: создан devices.json по умолчанию",
                dir.display()
            ));
        }

        let mut session = Session {
            dir,
            jobs,
            last_status: None,
            last_job_id: String::new(),
            last_device: "CE6000-60".to_string(),
            skipped: HashSet::new(),
            retries: HashMap::new(),
        };
        session.write_idle();
        Ok(session)
    }

    fn write_status(&mut self, state: &str, job_id: &str, message: &str, device: &str) {
        let key = StatusKey {
            state: state.to_string(),
            job_id: job_id.to_string(),
            message: message.to_string(),
            device: device.to_string(),
        };
        if self.last_status.as_ref() == Some(&key) {
            return;
        }
        let json = status::json(state, job_id, message, device);
        match util::write_atomic(&self.dir.join("status.json"), json.as_bytes()) {
            Ok(()) => {
                self.last_status = Some(key);
                if !job_id.is_empty() {
                    self.last_job_id = job_id.to_string();
                }
                if !device.is_empty() {
                    self.last_device = device.to_string();
                }
            }
            Err(e) => log::error(&format!(
                "{}: status.json не записан: {e}",
                self.dir.display()
            )),
        }
    }

    fn write_idle(&mut self) {
        let job_id = self.last_job_id.clone();
        let device = self.last_device.clone();
        self.write_status("idle", &job_id, "Готов к работе", &device);
    }

    fn pump(&mut self) -> Stats {
        let jobs = match list_jobs(&self.jobs) {
            Ok(jobs) => jobs,
            Err(e) => {
                log::error(&format!("{}: {e}", self.dir.display()));
                return Stats::default();
            }
        };

        if jobs.is_empty() {
            self.write_idle();
            return Stats::default();
        }

        let mut stats = Stats::default();
        for path in jobs {
            if self.skipped.contains(&path) {
                continue;
            }
            if !settled(&path) {
                stats.deferred += 1;
                continue;
            }
            match self.process(&path) {
                Outcome::Done => stats.done += 1,
                Outcome::Failed => stats.failed += 1,
                Outcome::Deferred => stats.deferred += 1,
            }
        }
        stats
    }

    fn process(&mut self, path: &Path) -> Outcome {
        let bytes = match fs::read(path) {
            Ok(bytes) => bytes,
            Err(e) => {
                let attempt = {
                    let counter = self.retries.entry(path.to_path_buf()).or_insert(0);
                    *counter += 1;
                    *counter
                };
                if attempt < MAX_READ_RETRIES {
                    log::warn(&format!(
                        "{}: чтение не удалось (попытка {attempt}): {e}",
                        path.display()
                    ));
                    return Outcome::Deferred;
                }
                self.retries.remove(path);
                let file_id = util::file_stem(path);
                self.record_failure(path, &file_id, &format!("файл недоступен: {e}"), "");
                return Outcome::Failed;
            }
        };
        self.retries.remove(path);

        let parsed = match job::parse(&bytes) {
            Ok(parsed) => parsed,
            Err(message) => {
                let file_id = util::file_stem(path);
                self.record_failure(path, &file_id, &message, "");
                return Outcome::Failed;
            }
        };
        for warning in &parsed.warnings {
            log::warn(&format!("{}: {warning}", path.display()));
        }

        let specs = job::load_devices(&self.dir);
        let device = job::resolve_device(&parsed, &specs);
        log::info(&format!(
            "{}: задание {} → {} ({}:{})",
            path.display(),
            parsed.job_id,
            device.name,
            device.vid,
            device.pid
        ));

        self.write_status(
            "sending",
            &parsed.job_id,
            &format!("Отправка задания {} на {}…", parsed.job_id, device.name),
            &device.name,
        );

        match self.send(&parsed, &device) {
            Ok(written) => {
                log::info(&format!(
                    "{}: отправлено {} байт",
                    parsed.job_id, written
                ));
                let mut note = String::new();
                match util::move_unique(path, &self.jobs.join("sent")) {
                    Ok(target) => log::info(&format!("перемещено: {}", target.display())),
                    Err(e) => {
                        log::error(&format!(
                            "задание отправлено, но файл не перемещён: {e}"
                        ));
                        self.skipped.insert(path.to_path_buf());
                        note = format!("; файл не перемещён: {e}");
                    }
                }
                let message = format!(
                    "Задание {} отправлено на {} ({} байт){}",
                    parsed.job_id, device.name, written, note
                );
                self.write_status("done", &parsed.job_id, &message, &device.name);
                Outcome::Done
            }
            Err(e) => {
                self.record_failure(path, &parsed.job_id, &e, &device.name);
                Outcome::Failed
            }
        }
    }

    fn send(&self, job: &Job, device: &ResolvedDevice) -> Result<usize, String> {
        let paths = device::resolve_paths(&device.vid, &device.pid)?;
        if paths.is_empty() {
            return Err(format!(
                "устройство {} ({}:{}) не найдено в системе",
                device.name, device.vid, device.pid
            ));
        }
        log::info(&format!("интерфейс: {}", paths[0]));

        let mut last_error = String::new();
        for path in &paths {
            match device::Device::open_path(path) {
                Ok(device_handle) => return device_handle.transmit(&job.payload),
                Err(e) => {
                    log::warn(&format!("открыть не удалось: {e}"));
                    last_error = e;
                }
            }
        }
        Err(format!(
            "не удалось открыть устройство {}: {last_error}",
            device.name
        ))
    }

    fn record_failure(&mut self, path: &Path, job_id: &str, error: &str, device: &str) {
        let label = if job_id.is_empty() { "?" } else { job_id };
        log::error(&format!(
            "{}: ошибка задания {label}: {error}",
            path.display()
        ));

        match util::move_unique(path, &self.jobs.join("failed")) {
            Ok(target) => log::info(&format!("перемещено в {}", target.display())),
            Err(e) => {
                log::error(&format!("не удалось переместить {}: {e}", path.display()));
                self.skipped.insert(path.to_path_buf());
            }
        }

        let device = if device.is_empty() {
            self.last_device.clone()
        } else {
            device.to_string()
        };
        let message = if job_id.is_empty() {
            format!("Ошибка отправки задания: {error}")
        } else {
            format!("Ошибка отправки {job_id}: {error}")
        };
        self.write_status("error", job_id, &message, &device);
    }
}

enum Outcome {
    Done,
    Failed,
    Deferred,
}

fn settled(path: &Path) -> bool {
    let modified = match fs::metadata(path).and_then(|m| m.modified()) {
        Ok(modified) => modified,
        Err(_) => return true,
    };
    match SystemTime::now().duration_since(modified) {
        Ok(age) => age >= SETTLE,
        Err(_) => true,
    }
}

fn list_jobs(dir: &Path) -> Result<Vec<PathBuf>, String> {
    let entries = fs::read_dir(dir).map_err(|e| format!("чтение {}: {e}", dir.display()))?;
    let mut found: Vec<(SystemTime, String, PathBuf)> = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        let is_file = entry.file_type().map(|t| t.is_file()).unwrap_or(false);
        if !is_file {
            continue;
        }
        let is_vcjob = path
            .extension()
            .map(|ext| ext.eq_ignore_ascii_case("vcjob"))
            .unwrap_or(false);
        if !is_vcjob {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name.to_ascii_lowercase().ends_with(".tmp") {
            continue;
        }
        let modified = entry
            .metadata()
            .and_then(|m| m.modified())
            .unwrap_or(SystemTime::UNIX_EPOCH);
        found.push((modified, name, path));
    }

    found.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    Ok(found.into_iter().map(|(_, _, path)| path).collect())
}

pub struct Engine {
    root: Option<PathBuf>,
    sessions: Vec<Session>,
    warned_missing_root: bool,
    warned_no_sessions: bool,
}

impl Engine {
    pub fn new(root: Option<PathBuf>) -> Engine {
        Engine {
            root,
            sessions: Vec::new(),
            warned_missing_root: false,
            warned_no_sessions: false,
        }
    }

    /// Пересканирует `Script Data` и подхватывает новые папки сессий.
    pub fn scan(&mut self) -> usize {
        let root = match &self.root {
            Some(root) => root.clone(),
            None => {
                if !self.warned_missing_root {
                    log::warn("переменная APPDATA не задана — папка сессий недоступна");
                    self.warned_missing_root = true;
                }
                return self.sessions.len();
            }
        };

        if !root.is_dir() {
            if !self.warned_missing_root {
                log::warn(&format!(
                    "папка сессий не найдена: {} (ожидание)",
                    root.display()
                ));
                self.warned_missing_root = true;
            }
            self.sessions.clear();
            return 0;
        }
        self.warned_missing_root = false;

        let discovered = discover_sessions(&root);
        self.sessions.retain(|s| discovered.iter().any(|p| p == &s.dir));

        for dir in discovered {
            if self.sessions.iter().any(|s| s.dir == dir) {
                continue;
            }
            match Session::open(dir.clone()) {
                Ok(session) => {
                    log::info(&format!("сессия: {}", dir.display()));
                    self.sessions.push(session);
                }
                Err(e) => log::error(&format!("сессия {}: {e}", dir.display())),
            }
        }

        if self.sessions.is_empty() {
            if !self.warned_no_sessions {
                log::info("активных сессий VectorCraft пока нет — жду маркер vectorcut.json");
                self.warned_no_sessions = true;
            }
        } else {
            self.warned_no_sessions = false;
        }

        self.sessions.len()
    }

    /// Обрабатывает очереди всех известных сессий (старые задания первыми).
    pub fn poll(&mut self) -> Stats {
        let mut total = Stats::default();
        for session in &mut self.sessions {
            let stats = session.pump();
            if !stats.is_empty() {
                log::info(&format!(
                    "{}: отправлено {}, ошибок {}, отложено {}",
                    session.dir.display(),
                    stats.done,
                    stats.failed,
                    stats.deferred
                ));
            }
            total.merge(stats);
        }
        total
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discover_requires_marker() {
        let base = std::env::temp_dir().join(format!("vc-agent-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let with = base.join("with-marker");
        let without = base.join("without-marker");
        fs::create_dir_all(&with).unwrap();
        fs::create_dir_all(&without).unwrap();
        fs::write(with.join("vectorcut.json"), b"{}").unwrap();

        let found = discover_sessions(&base);
        assert_eq!(found, vec![with.clone()]);
        assert!(!found.contains(&without));
        let _ = fs::remove_dir_all(&base);
    }
}
