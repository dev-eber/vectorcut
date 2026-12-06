//! Режим агента: dev или production.
//!
//! Определяется флагом `--dev` или файлом `%LOCALAPPDATA%\VectorCut\mode.json`,
//! который пишет приложение при старте. От режима зависят лог и конфиг запуска.

use std::fs;
use std::path::PathBuf;
use std::sync::OnceLock;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Mode {
    Dev,
    Production,
}

static MODE: OnceLock<Mode> = OnceLock::new();

/// `--dev` важнее файла; если нет ни того, ни другого — production.
pub fn init(dev_flag: bool) {
    let mode = if dev_flag { Mode::Dev } else { read_marker() };
    let _ = MODE.set(mode);
}

pub fn get() -> Mode {
    *MODE.get().unwrap_or(&Mode::Production)
}

pub fn name() -> &'static str {
    match get() {
        Mode::Dev => "dev",
        Mode::Production => "production",
    }
}

fn marker() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA")
        .map(|base| PathBuf::from(base).join("VectorCut").join("mode.json"))
}

fn read_marker() -> Mode {
    let Some(path) = marker() else {
        return Mode::Production;
    };
    let Ok(text) = fs::read_to_string(path) else {
        return Mode::Production;
    };
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
    if text.to_lowercase().contains("\"dev\"") {
        Mode::Dev
    } else {
        Mode::Production
    }
}
