//! Лог агента: `%LOCALAPPDATA%\VectorCut\agent.log` (в dev-режиме `agent.dev.log`).
//!
//! Ротация: файл до 1 МиБ, всего не больше 3 файлов
//! (`agent.log`, `agent.log.1`, `agent.log.2`).
//!
//! Если `%LOCALAPPDATA%` недоступен для записи (крайне редко), берём
//! `logs\` рядом с exe, затем `%TEMP%\VectorCut`. Причина видна в `--self-test`.

use crate::time;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

const MAX_BYTES: u64 = 1024 * 1024;
const MAX_FILES: usize = 3;

struct Inner {
    file: Option<File>,
    size: u64,
}

struct Logger {
    path: PathBuf,
    inner: Mutex<Inner>,
}

static LOGGER: OnceLock<Option<Logger>> = OnceLock::new();
static INIT_ERROR: OnceLock<String> = OnceLock::new();
static INIT_DIAG: OnceLock<String> = OnceLock::new();

pub fn init(mode: crate::env::Mode) {
    match Logger::open(mode) {
        Ok(logger) => {
            let _ = LOGGER.set(Some(logger));
        }
        Err(error) => {
            let _ = INIT_ERROR.set(error);
            let _ = LOGGER.set(None);
        }
    }
}

pub fn path() -> Option<PathBuf> {
    match LOGGER.get() {
        Some(Some(logger)) => Some(logger.path.clone()),
        _ => None,
    }
}

/// Причина, по которой журнал не открылся (для `--self-test`).
pub fn last_error() -> Option<String> {
    INIT_ERROR.get().cloned()
}

/// Ошибки каталогов-кандидатов, даже если журнал в итоге открылся
/// в резервном месте (для диагностики в `--self-test`).
pub fn diagnostics() -> Option<String> {
    INIT_DIAG.get().cloned()
}

pub fn info(msg: &str) {
    write("INFO", msg);
}

pub fn warn(msg: &str) {
    write("WARN", msg);
}

pub fn error(msg: &str) {
    write("ERROR", msg);
}

pub fn debug(msg: &str) {
    write("DEBUG", msg);
}

fn write(level: &str, msg: &str) {
    let logger = match LOGGER.get() {
        Some(Some(logger)) => logger,
        _ => return,
    };
    let line = format!(
        "{} [{}] {}",
        time::now_local_rfc3339(),
        level,
        sanitize(msg)
    );
    logger.write_line(&line);
}

fn sanitize(msg: &str) -> String {
    msg.replace("\r\n", " | ")
        .replace('\n', " | ")
        .replace('\r', " | ")
}

fn candidate_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(v) = std::env::var_os("LOCALAPPDATA") {
        if !v.is_empty() {
            dirs.push(PathBuf::from(v).join("VectorCut"));
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            dirs.push(parent.join("logs"));
        }
    }
    if let Some(v) = std::env::var_os("TEMP") {
        if !v.is_empty() {
            dirs.push(PathBuf::from(v).join("VectorCut"));
        }
    }
    dirs
}

fn suffixed(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_os_string();
    name.push(suffix);
    PathBuf::from(name)
}

impl Logger {
    fn open(mode: crate::env::Mode) -> Result<Logger, String> {
        let mut errors: Vec<String> = Vec::new();
        for dir in candidate_dirs() {
            match fs::create_dir_all(&dir) {
                Ok(()) => {}
                Err(e) => {
                    errors.push(format!("{}: {e}", dir.display()));
                    continue;
                }
            }
            let name = if mode == crate::env::Mode::Dev { "agent.dev.log" } else { "agent.log" };
        let path = dir.join(name);
            match OpenOptions::new().create(true).append(true).open(&path) {
                Ok(file) => {
                    let size = file.metadata().map(|m| m.len()).unwrap_or(0);
                    let logger = Logger {
                        path,
                        inner: Mutex::new(Inner {
                            file: Some(file),
                            size,
                        }),
                    };
                    logger.write_line("--- запуск журнала ---");
                    if !errors.is_empty() {
                        let _ = INIT_DIAG.set(errors.join("; "));
                    }
                    return Ok(logger);
                }
                Err(e) => errors.push(format!("{}: {e}", path.display())),
            }
        }
        if errors.is_empty() {
            Err("не удалось определить каталог журнала".to_string())
        } else {
            let text = errors.join("; ");
            let _ = INIT_DIAG.set(text.clone());
            Err(text)
        }
    }

    fn write_line(&self, line: &str) {
        let mut guard = match self.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        let need = line.len() as u64 + 1;

        if guard.file.is_none() {
            guard.file = OpenOptions::new()
                .create(true)
                .append(true)
                .open(&self.path)
                .ok();
            guard.size = guard
                .file
                .as_ref()
                .and_then(|f| f.metadata().ok())
                .map(|m| m.len())
                .unwrap_or(0);
        }

        if guard.file.is_some() && guard.size + need > MAX_BYTES {
            self.rotate(&mut guard);
        }

        if let Some(file) = guard.file.as_mut() {
            if file.write_all(line.as_bytes()).is_ok() && file.write_all(b"\n").is_ok() {
                guard.size += need;
            }
        }
    }

    fn rotate(&self, guard: &mut Inner) {
        if let Some(file) = guard.file.take() {
            drop(file);
        }
        let p1 = suffixed(&self.path, ".1");
        let p2 = suffixed(&self.path, ".2");

        if MAX_FILES >= 3 {
            let _ = fs::remove_file(&p2);
            if p1.exists() {
                let _ = fs::rename(&p1, &p2);
            }
            if self.path.exists() {
                let _ = fs::rename(&self.path, &p1);
            }
        } else {
            let _ = fs::remove_file(&self.path);
        }

        guard.file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.path)
            .ok();
        guard.size = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_flattens_newlines() {
        assert_eq!(sanitize("a\nb\r\nc"), "a | b | c");
    }

    #[test]
    fn suffixed_names() {
        assert_eq!(
            suffixed(Path::new(r"C:\x\agent.log"), ".1"),
            PathBuf::from(r"C:\x\agent.log.1")
        );
    }
}
