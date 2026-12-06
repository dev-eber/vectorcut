//! Запуск VectorCut по просьбе скрипта из VectorCraft.
//!
//! Скрипт не умеет запускать процессы, поэтому он кладёт рядом с собой файл
//! `open.request`, а агент по нему стартует приложение.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};

use crate::log;

const REQUEST: &str = "open.request";
const COOLDOWN: Duration = Duration::from_secs(3);

static mut LAST_LAUNCH: Option<Instant> = None;

fn last_launch() -> Option<Instant> {
    unsafe { LAST_LAUNCH }
}

fn set_last_launch(t: Instant) {
    unsafe {
        LAST_LAUNCH = Some(t);
    }
}

/// Как запускать приложение: путь, аргументы и рабочий каталог.
struct Launch {
    command: String,
    args: Vec<String>,
    cwd: Option<PathBuf>,
}

fn read_launch(file: &Path) -> Option<Launch> {
    let text = fs::read_to_string(file).ok()?;
    // PowerShell 5.1 пишет UTF-8 с BOM — снимаем его перед разбором.
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
    let json: serde_json::Value = serde_json::from_str(text).ok()?;
    let command = json.get("command")?.as_str()?.to_string();
    let args = json
        .get("args")
        .and_then(|value| value.as_array())
        .map(|list| {
            list.iter()
                .filter_map(|item| item.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();
    let cwd = json
        .get("cwd")
        .and_then(|value| value.as_str())
        .map(PathBuf::from);
    Some(Launch { command, args, cwd })
}

/// launch.dev.json (сборка из исходников) важнее launch.json (установленное
/// приложение): так команда из VectorCraft поднимает то приложение, которым
/// сейчас работают.
fn launch_config() -> Option<Launch> {
    let base = std::env::var_os("LOCALAPPDATA")?;
    let dir = PathBuf::from(base).join("VectorCut");
    let dev = dir.join("launch.dev.json");
    let prod = dir.join("launch.json");

    // В dev поднимаем сборку из исходников, в production — установленную;
    // второй файл остаётся запасным вариантом.
    let (first, second) = match crate::env::get() {
        crate::env::Mode::Dev => (dev, prod),
        crate::env::Mode::Production => (prod, dev),
    };
    read_launch(&first).or_else(|| read_launch(&second))
}

/// Запуск приложения напрямую, без `cmd /C start`: иначе мелькает окно
/// консоли. Флаг CREATE_NO_WINDOW гасит и его, если приложение вдруг консольное.
fn spawn_app(config: &Launch) -> std::io::Result<()> {
    let mut cmd = Command::new(&config.command);
    // Иначе Electron из унаследованного окружения тихо уходит в режим Node.
    cmd.env_remove("ELECTRON_RUN_AS_NODE");
    cmd.env_remove("ELECTRON_NO_ATTACH_CONSOLE");
    cmd.env_remove("ELECTRON_ENABLE_LOGGING");
    if !config.args.is_empty() {
        cmd.args(&config.args);
    }
    if let Some(cwd) = &config.cwd {
        cmd.current_dir(cwd);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.spawn().map(|_| ())
}

fn sessions(root: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let Ok(entries) = fs::read_dir(root) else {
        return out;
    };
    for entry in entries.flatten() {
        let dir = entry.path();
        if dir.is_dir() && dir.join("vectorcut.json").is_file() {
            out.push(dir);
        }
    }
    out
}

/// Проверить запросы на запуск приложения и выполнить их.
pub fn poll(root: &Path) {
    for dir in sessions(root) {
        let request = dir.join(REQUEST);
        if !request.is_file() {
            continue;
        }

        if let Some(t) = last_launch() {
            if t.elapsed() < COOLDOWN {
                continue;
            }
        }

        let config = match launch_config() {
            Some(c) => c,
            None => {
                log::warn("open.request: не задана команда запуска (launch.json)");
                let _ = fs::remove_file(&request);
                continue;
            }
        };

        log::info(&format!("open.request: запускаю приложение {}", config.command));
        let result = spawn_app(&config);

        match result {
            Ok(_) => {
                set_last_launch(Instant::now());
                let _ = fs::remove_file(&request);
            }
            Err(e) => {
                log::error(&format!(
                    "open.request: не удалось запустить {}: {e}",
                    config.command
                ));
                let _ = fs::remove_file(&request);
            }
        }
    }

    poll_plugin_requests();
}

/// Запрос от плагина VectorCut: он не умеет запускать процессы и пишет
/// файл в свой кэш, а агент по нему открывает приложение.
fn poll_plugin_requests() {
    let Some(base) = std::env::var_os("APPDATA") else {
        return;
    };
    let storage = PathBuf::from(base)
        .join("VectorCraft")
        .join("Plug-ins")
        .join("storage");
    let Ok(entries) = fs::read_dir(&storage) else {
        return;
    };

    for entry in entries.flatten() {
        let cache = entry.path().join("cache");
        let Ok(files) = fs::read_dir(&cache) else {
            continue;
        };
        for file in files.flatten() {
            let path = file.path();
            if !path.is_file() {
                continue;
            }
            let Ok(data) = fs::read(&path) else {
                continue;
            };
            if !data.starts_with(b"{\"format\":\"vectorcut.open\"") {
                continue;
            }
            if let Some(t) = last_launch() {
                if t.elapsed() < COOLDOWN {
                    continue;
                }
            }
            let Some(config) = launch_config() else {
                log::warn("запрос плагина: не задана команда запуска (launch.json)");
                let _ = fs::remove_file(&path);
                continue;
            };
            log::info(&format!("запрос плагина: запускаю приложение {}", config.command));
            match spawn_app(&config) {
                Ok(_) => {
                    set_last_launch(Instant::now());
                    let _ = fs::remove_file(&path);
                }
                Err(e) => {
                    log::error(&format!(
                        "запрос плагина: не удалось запустить {}: {e}",
                        config.command
                    ));
                    let _ = fs::remove_file(&path);
                }
            }
        }
    }
}
