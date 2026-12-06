//! VectorCutAgent — фоновый агент VectorCut для плоттера Graphtec CE6000.
//!
//! Без аргументов запускается как фоновый процесс без окна и консоли.
//! Остальные режимы — диагностика и обслуживание.

#![cfg_attr(not(test), windows_subsystem = "windows")]

mod device;
mod env;
mod job;
mod launch;
mod log;
mod queue;
mod status;
mod time;
mod util;
mod win;

use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::Duration;

const MUTEX_NAME: &str = r"Local\VectorCutAgent.SingleInstance";
const VERSION: &str = env!("CARGO_PKG_VERSION");
const POLL: Duration = Duration::from_secs(2);
const RUN_VALUE: &str = "VectorCutAgent";
const DEFAULT_VID: &str = "0B4D";
const DEFAULT_PID: &str = "1122";

fn main() {
    let raw_args: Vec<String> = std::env::args().skip(1).collect();
    let dev_flag = raw_args.iter().any(|arg| arg == "--dev");
    env::init(dev_flag);
    log::init(env::get());
    std::panic::set_hook(Box::new(|info| {
        log::error(&format!("ПАНИКА: {info}"));
    }));

    let args: Vec<String> = raw_args
        .iter()
        .filter(|arg| arg.as_str() != "--dev")
        .cloned()
        .collect();
    let code = match args.first().map(String::as_str) {
        None => cmd_daemon(),
        Some("--once") => cmd_once(),
        Some("--send") => cmd_send(args.get(1).map(String::as_str)),
        Some("--install") => cmd_install(),
        Some("--uninstall") => cmd_uninstall(),
        Some("--self-test") => cmd_self_test(),
        Some("--media") => cmd_media(),
        Some("--raw") => cmd_raw(args.get(1).map(String::as_str)),
        Some("--jog") => cmd_jog(args.get(1).map(String::as_str), args.get(2).map(String::as_str)),
        Some("--session") => cmd_session(args.get(1).map(String::as_str)),
        Some("-h") | Some("--help") => {
            usage();
            0
        }
        Some(other) => {
            win::print_line(&format!("Неизвестный аргумент: {other}"));
            usage();
            1
        }
    };
    std::process::exit(code);
}

fn usage() {
    win::print_line("VectorCutAgent — фоновый агент VectorCut для Graphtec CE6000");
    win::print_line("  (без аргументов)    запустить фоновый агент (без окна и консоли)");
    win::print_line("  --once              обработать очередь один раз и выйти");
    win::print_line("  --send <файл>       отправить один .vcjob и выйти");
    win::print_line("  --dev               запустить в dev-режиме (лог agent.dev.log, dev-конфиг запуска)");
    win::print_line("  --self-test         найти и открыть плоттер, ничего не записывая");
    win::print_line("  --media             спросить плоттер о размерах (проба запросов, без резки)");
    win::print_line("  --raw \"<команда>\"   отправить команду плоттеру; с \"?\" в начале — прочитать ответ");
    win::print_line("  --install           прописать автозапуск в HKCU\\...\\Run");
    win::print_line("  --uninstall         убрать автозапуск");
}


/// Проба запросов к плоттеру: что он вообще отвечает. Ничего не режет.
fn cmd_media() -> i32 {
    win::print_line(&format!("VectorCutAgent {VERSION} — опрос плоттера"));
    let candidates = match device::resolve_paths(DEFAULT_VID, DEFAULT_PID) {
        Ok(list) if !list.is_empty() => list,
        Ok(_) => return cli_error("интерфейс плоттера не найден"),
        Err(e) => return cli_error(&e),
    };
    let device = match device::Device::open_path(&candidates[0]) {
        Ok(device) => device,
        Err(e) => return cli_error(&format!("открыть плоттер: {e}")),
    };

    for cmd in ["FG", "OH", "U", "[", "G"] {
        match device.query(cmd, 900) {
            Some(reply) => win::print_line(&format!("{cmd} -> {reply}")),
            None => win::print_line(&format!("{cmd} -> нет ответа")),
        }
    }
    0
}
/// Отправка произвольной команды плоттеру: `--raw "PR;PU0,-1000;"`.
/// Если строка начинается с `?`, команда уходит как запрос и печатается ответ.
fn cmd_raw(arg: Option<&str>) -> i32 {
    let Some(arg) = arg.map(str::trim).filter(|value| !value.is_empty()) else {
        return cli_error("нужна команда: --raw \"PR;PU0,-1000;\" (или \"?O\" для чтения)");
    };
    let as_query = arg.starts_with('?');
    let command = if as_query { arg.trim_start_matches('?') } else { arg };

    let candidates = match device::resolve_paths(DEFAULT_VID, DEFAULT_PID) {
        Ok(list) if !list.is_empty() => list,
        Ok(_) => return cli_error("интерфейс плоттера не найден"),
        Err(e) => return cli_error(&e),
    };
    let device = match device::Device::open_path(&candidates[0]) {
        Ok(device) => device,
        Err(e) => return cli_error(&format!("открыть плоттер: {e}")),
    };

    if as_query {
        match device.query(command, 1500) {
            Some(reply) => {
                win::print_line(&format!("{command} -> {reply}"));
                0
            }
            None => {
                win::print_line(&format!("{command} -> нет ответа"));
                1
            }
        }
    } else {
        match device.transmit(command) {
            Ok(bytes) => {
                win::print_line(&format!("отправлено {bytes} байт: {command}"));
                0
            }
            Err(e) => cli_error(&format!("отправка не удалась: {e}")),
        }
    }
}

/// Постоянный сеанс связи с плоттером, пока открыт диалог управления кареткой.
/// Читает команды из stdin и печатает ответы в stdout:
///   `JOG dx dy`  — сдвиг в шагах плоттера
///   `POS`        — текущая позиция
///   `ORIGIN`     — сделать текущую точку началом координат
///   `FAST on|off`— повышенная/обычная скорость пера
///   `QUIT`       — выйти
fn cmd_session(protocol: Option<&str>) -> i32 {
    let _ = protocol;
    let gpgl = false; // всегда HP-GL: GP-GL по этому каналу не работает
    let move_prefix = if gpgl { "M" } else { "PA;PU" };
    let move_suffix = if gpgl { ";" } else { ";" };
    let pos_cmd = if gpgl { "O;" } else { "OA;" };

    let candidates = match device::resolve_paths(DEFAULT_VID, DEFAULT_PID) {
        Ok(list) if !list.is_empty() => list,
        Ok(_) => {
            win::print_line("ERR нет интерфейса плоттера");
            return 1;
        }
        Err(e) => {
            win::print_line(&format!("ERR {e}"));
            return 1;
        }
    };
    let path = candidates[0].clone();

    // Порт открываем на команду и закрываем сразу: плоттер выполняет блок
    // только после закрытия порта (иначе висит «Обработка»).
    let open = || match device::Device::open_path(&path) {
        Ok(device) => Ok(device),
        Err(e) => Err(format!("ERR открыть плоттер: {e}")),
    };

    let read_position = |device: &device::Device| -> Option<[f64; 2]> {
        let reply = device.query(pos_cmd, 1200)?;
        let body = match reply.find("->") {
            Some(index) => reply[index + 2..].to_string(),
            None => reply,
        };
        let values: Vec<f64> = body
            .split(',')
            .filter_map(|part| part.trim().parse::<f64>().ok())
            .collect();
        if values.len() >= 2 {
            Some([values[0], values[1]])
        } else {
            None
        }
    };

    let read_limits = |device: &device::Device| -> Option<[f64; 4]> {
        let reply = device.query("OH;", 1200)?;
        let body = match reply.find("->") {
            Some(index) => reply[index + 2..].to_string(),
            None => reply,
        };
        let values: Vec<f64> = body
            .split(',')
            .filter_map(|part| part.trim().parse::<f64>().ok())
            .collect();
        if values.len() >= 4 {
            Some([values[0], values[1], values[2], values[3]])
        } else {
            None
        }
    };

    // Границы и позицию читаем один раз при старте сеанса: они зависят от
    // загруженного материала, поэтому брать их из констант нельзя.
    let mut limits = [0.0_f64, 0.0, 200000.0, 23548.0];
    let mut position: Option<[f64; 2]> = None;
    if let Ok(device) = open() {
        if let Some(values) = read_limits(&device) {
            limits = values;
        }
        position = read_position(&device);
    }

    let stdin = std::io::stdin();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let line = line.trim().to_string();
        if line.is_empty() {
            continue;
        }
        let mut parts = line.split_whitespace();
        let command = parts.next().unwrap_or("").to_uppercase();

        match command.as_str() {
            "QUIT" => break,
            "POS" => {
                if let Ok(device) = open() {
                    if let Some(values) = read_position(&device) {
                        position = Some(values);
                    }
                }
                let pos = position.unwrap_or([0.0, 0.0]);
                win::print_line(&format!("POS {:.0} {:.0}", pos[0], pos[1]));
            }
            "SYNC" => {
                if let Ok(device) = open() {
                    if let Some(values) = read_limits(&device) {
                        limits = values;
                    }
                    position = read_position(&device).or(position);
                }
                let pos = position.unwrap_or([0.0, 0.0]);
                win::print_line(&format!(
                    "LIM {:.0} {:.0} {:.0} {:.0} POS {:.0} {:.0}",
                    limits[0], limits[1], limits[2], limits[3], pos[0], pos[1]
                ));
            }
            "FAST" => {
                let fast = parts
                    .next()
                    .map(|value| value.eq_ignore_ascii_case("on"))
                    .unwrap_or(false);
                let block = if fast { "VS40;" } else { "VS20;" };
                if let Ok(device) = open() {
                    let _ = device.transmit(block);
                }
                win::print_line(&format!("FAST {}", if fast { "on" } else { "off" }));
            }
            "ORIGIN" => {
                let mut current = position;
                if let Ok(device) = open() {
                    if let Some(values) = read_position(&device) {
                        current = Some(values);
                    }
                    if let Some([x, y]) = current {
                        let block = format!(
                            "IP{:.0},{:.0},{:.0},{:.0};",
                            x,
                            y,
                            x + (limits[2] - limits[0]),
                            y + (limits[3] - limits[1])
                        );
                        if let Err(e) = device.transmit(&block) {
                            win::print_line(&format!("ERR {e}"));
                            let _ = std::io::stdout().flush();
                            continue;
                        }
                        position = Some([0.0, 0.0]);
                        win::print_line("ORIGIN 0 0");
                    } else {
                        win::print_line("ERR нет позиции");
                    }
                } else {
                    win::print_line("ERR нет связи");
                }
            }
            "JOG" => {
                let dx: f64 = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0.0);
                let dy: f64 = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0.0);
                let steps: i64 = parts
                    .next()
                    .and_then(|v| v.parse::<i64>().ok())
                    .unwrap_or(1)
                    .clamp(1, 20);

                if position.is_none() {
                    if let Ok(device) = open() {
                        position = read_position(&device);
                    }
                }
                let Some(base) = position else {
                    win::print_line("ERR нет позиции");
                    let _ = std::io::stdout().flush();
                    continue;
                };

                let clamp = |value: f64, min: f64, max: f64| value.max(min).min(max);
                let mut block = String::from("");
                let mut target = base;
                for _ in 0..steps {
                    let nx = clamp(target[0] + dx, limits[0], limits[2]);
                    let ny = clamp(target[1] + dy, limits[1], limits[3]);
                    if (nx - target[0]).abs() < 0.5 && (ny - target[1]).abs() < 0.5 {
                        break;
                    }
                    target = [nx, ny];
                    block.push_str(&format!("{}{:.0},{:.0}{}", move_prefix, nx, ny, move_suffix));
                }
                if target == base {
                    win::print_line(&format!("POS {:.0} {:.0}", base[0], base[1]));
                    let _ = std::io::stdout().flush();
                    continue;
                }
                let Ok(device) = open() else {
                    win::print_line("ERR нет связи");
                    let _ = std::io::stdout().flush();
                    continue;
                };
                if let Err(e) = device.transmit(&block) {
                    win::print_line(&format!("ERR {e}"));
                    let _ = std::io::stdout().flush();
                    continue;
                }
                drop(device);
                position = Some(target);
                win::print_line(&format!("POS {:.0} {:.0}", target[0], target[1]));
            }
            _ => win::print_line("ERR неизвестная команда"),
        }
        let _ = std::io::stdout().flush();
    }
    0
}

/// Сдвиг головки за один сеанс связи: читаем позицию и границы, двигаемся
/// абсолютно и читаем позицию снова. Печатает "POS x y" в шагах плоттера.
fn cmd_jog(dx: Option<&str>, dy: Option<&str>) -> i32 {
    let dx: f64 = dx.and_then(|v| v.trim().parse().ok()).unwrap_or(0.0);
    let dy: f64 = dy.and_then(|v| v.trim().parse().ok()).unwrap_or(0.0);
    if dx == 0.0 && dy == 0.0 {
        return cli_error("нужен сдвиг: --jog <dx> <dy> в шагах плоттера");
    }

    let candidates = match device::resolve_paths(DEFAULT_VID, DEFAULT_PID) {
        Ok(list) if !list.is_empty() => list,
        Ok(_) => return cli_error("интерфейс плоттера не найден"),
        Err(e) => return cli_error(&e),
    };
    let device = match device::Device::open_path(&candidates[0]) {
        Ok(device) => device,
        Err(e) => return cli_error(&format!("открыть плоттер: {e}")),
    };

    let parse = |text: Option<String>, need: usize| -> Option<Vec<f64>> {
        let text = text?;
        let body = match text.find("->") {
            Some(index) => text[index + 2..].to_string(),
            None => text,
        };
        let values: Vec<f64> = body
            .split(',')
            .filter_map(|part| part.trim().parse::<f64>().ok())
            .collect();
        if values.len() >= need {
            Some(values)
        } else {
            None
        }
    };

    let limits = parse(device.query("OH;", 1500), 4).unwrap_or_else(|| vec![0.0, 0.0, 200000.0, 14564.0]);
    let position = match parse(device.query("OA;", 1500), 2) {
        Some(values) => values,
        None => return cli_error("плоттер не сообщил позицию (OA)"),
    };

    let clamp = |value: f64, min: f64, max: f64| value.max(min).min(max);
    let tx = clamp(position[0] + dx, limits[0], limits[2]);
    let ty = clamp(position[1] + dy, limits[1], limits[3]);
    if (tx - position[0]).abs() < 0.5 && (ty - position[1]).abs() < 0.5 {
        win::print_line(&format!("POS {:.0} {:.0}", position[0], position[1]));
        win::print_line("край рабочей области");
        return 0;
    }

    let block = format!("PA;PU{:.0},{:.0};", tx, ty);
    if let Err(e) = device.transmit(&block) {
        return cli_error(&format!("отправка не удалась: {e}"));
    }
    std::thread::sleep(Duration::from_millis(400));

    let after = parse(device.query("OA;", 1500), 2).unwrap_or_else(|| vec![tx, ty]);
    win::print_line(&format!("POS {:.0} {:.0}", after[0], after[1]));
    win::print_line(&format!("OK {block}"));
    0
}

fn cli_error(message: &str) -> i32 {
    win::print_line(&format!("ОШИБКА: {message}"));
    log::error(message);
    1
}

/// Фоновый режим. Возвращает код только при невозможности продолжить.
fn cmd_daemon() -> i32 {
    let _singleton = match win::acquire_singleton(MUTEX_NAME) {
        win::SingletonResult::Acquired(guard) => Some(guard),
        win::SingletonResult::AlreadyRunning => {
            log::info("агент уже запущен — выходим без сообщений");
            return 0;
        }
        win::SingletonResult::Failed(e) => {
            log::warn(&format!("не удалось создать мьютекс: {e}"));
            None
        }
    };

    let root = queue::sessions_root();
    log::info(&format!(
        "VectorCutAgent {VERSION} запущен: pid={}, exe={:?}, сессии={:?}, лог={:?}",
        std::process::id(),
        win::exe_path(),
        root,
        log::path()
    ));
    log::info(&format!("режим: {}", env::name()));

    let mut engine = queue::Engine::new(root);
    engine.scan();

    loop {
        engine.scan();
        engine.poll();
        if let Some(dir) = queue::sessions_root() {
            launch::poll(&dir);
        }
        thread::sleep(POLL);
    }
}

fn cmd_once() -> i32 {
    let _singleton = match win::acquire_singleton(MUTEX_NAME) {
        win::SingletonResult::Acquired(guard) => Some(guard),
        win::SingletonResult::AlreadyRunning => {
            win::print_line("Агент уже запущен — --once пропущен, чтобы не дублировать отправку.");
            log::info("--once: агент уже запущен, выходим");
            return 0;
        }
        win::SingletonResult::Failed(e) => {
            win::print_line(&format!("ВНИМАНИЕ: мьютекс: {e}"));
            log::warn(&format!("не удалось создать мьютекс: {e}"));
            None
        }
    };

    let root = queue::sessions_root();
    let mut engine = queue::Engine::new(root);
    let sessions = engine.scan();
    let stats = engine.poll();

    let summary = format!(
        "Сессий: {sessions}; отправлено: {}; ошибок: {}; отложено: {}",
        stats.done, stats.failed, stats.deferred
    );
    win::print_line(&summary);
    log::info(&format!("--once завершён: {summary}"));
    0
}

fn cmd_send(arg: Option<&str>) -> i32 {
    let arg = match arg {
        Some(arg) => arg,
        None => {
            win::print_line("Использование: VectorCutAgent.exe --send <путь к .vcjob>");
            return 1;
        }
    };
    let path = Path::new(arg);
    let data = match std::fs::read(path) {
        Ok(data) => data,
        Err(e) => return cli_error(&format!("не удалось прочитать {}: {e}", path.display())),
    };
    let parsed = match job::parse(&data) {
        Ok(parsed) => parsed,
        Err(e) => return cli_error(&format!("задание не разобрано: {e}")),
    };

    let session_dir = find_session_dir(path);
    let specs = session_dir
        .as_deref()
        .map(job::load_devices)
        .unwrap_or_default();
    let target = job::resolve_device(&parsed, &specs);

    win::print_line(&format!(
        "Задание: {}; устройство: {} ({}:{})",
        parsed.job_id, target.name, target.vid, target.pid
    ));
    log::info(&format!(
        "--send: {} → {} ({}:{})",
        parsed.job_id, target.name, target.vid, target.pid
    ));

    let candidates = match device::resolve_paths(&target.vid, &target.pid) {
        Ok(candidates) => candidates,
        Err(e) => return cli_error(&e),
    };
    if candidates.is_empty() {
        return cli_error(&format!(
            "устройство {} ({}:{}) не найдено",
            target.name, target.vid, target.pid
        ));
    }
    win::print_line(&format!("Интерфейс: {}", candidates[0]));

    let mut last_error = String::new();
    for candidate in &candidates {
        match device::Device::open_path(candidate) {
            Ok(device) => match device.transmit(&parsed.payload) {
                Ok(written) => {
                    win::print_line(&format!(
                        "OK: задание {} отправлено ({} байт payload + ETX)",
                        parsed.job_id, written
                    ));
                    log::info(&format!("--send: отправлено {written} байт"));
                    return 0;
                }
                Err(e) => {
                    last_error = e;
                    break;
                }
            },
            Err(e) => {
                win::print_line(&format!("Открыть не удалось: {e}"));
                last_error = e;
            }
        }
    }

    cli_error(&format!("ошибка отправки: {last_error}"))
}

fn cmd_install() -> i32 {
    let exe = match std::env::current_exe() {
        Ok(exe) => exe,
        Err(e) => return cli_error(&format!("не удалось определить путь к exe: {e}")),
    };
    let command = format!("\"{}\"", exe.display());
    match win::set_run_entry(RUN_VALUE, &command) {
        Ok(()) => {
            win::print_line(&format!(
                "Автозапуск установлен: HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\\{RUN_VALUE}"
            ));
            win::print_line(&format!("Значение: {command}"));
            log::info(&format!("--install: {command}"));
            0
        }
        Err(e) => cli_error(&format!("не удалось записать автозапуск: {e}")),
    }
}

fn cmd_uninstall() -> i32 {
    match win::delete_run_entry(RUN_VALUE) {
        Ok(true) => {
            win::print_line("Автозапуск удалён из HKCU\\...\\Run.");
            log::info("--uninstall: запись удалена");
            0
        }
        Ok(false) => {
            win::print_line("Запись автозапуска не найдена — удалять нечего.");
            0
        }
        Err(e) => cli_error(&format!("не удалось удалить автозапуск: {e}")),
    }
}

fn cmd_self_test() -> i32 {
    win::print_line(&format!("VectorCutAgent {VERSION} — самопроверка"));
    if let Some(exe) = win::exe_path() {
        win::print_line(&format!("exe: {}", exe.display()));
    }
    match log::path() {
        Some(path) => {
            let fallback = match std::env::var_os("LOCALAPPDATA") {
                Some(local) => !path.starts_with(Path::new(&local)),
                None => true,
            };
            win::print_line(&format!(
                "лог: {}{}",
                path.display(),
                if fallback { " (резервный)" } else { "" }
            ));
            if fallback {
                if let Some(diag) = log::diagnostics() {
                    win::print_line(&format!("  причина: {diag}"));
                }
            }
        }
        None => win::print_line(&format!(
            "лог: НЕДОСТУПЕН — {}",
            log::last_error().unwrap_or_else(|| "неизвестная ошибка".to_string())
        )),
    }

    match queue::sessions_root() {
        Some(root) => {
            let sessions = if root.is_dir() {
                queue::discover_sessions(&root)
            } else {
                Vec::new()
            };
            win::print_line(&format!(
                "сессии: {} (найдено: {})",
                root.display(),
                sessions.len()
            ));
            for session in sessions {
                win::print_line(&format!("  {}", session.display()));
            }
        }
        None => win::print_line("сессии: APPDATA не задана"),
    }

    win::print_line("USBPRINT-интерфейсы:");
    match device::usbprint_paths() {
        Ok(paths) => {
            if paths.is_empty() {
                win::print_line("  (не найдено)");
            }
            for path in &paths {
                win::print_line(&format!("  {path}"));
            }
        }
        Err(e) => win::print_line(&format!("  ошибка перечисления: {e}")),
    }

    let candidates = match device::resolve_paths(DEFAULT_VID, DEFAULT_PID) {
        Ok(candidates) => candidates,
        Err(e) => return cli_error(&e),
    };
    if candidates.is_empty() {
        win::print_line(&format!(
            "интерфейс VID_{DEFAULT_VID}&PID_{DEFAULT_PID} не найден"
        ));
        log::error("--self-test: интерфейс не найден");
        return 1;
    }

    win::print_line(&format!("интерфейс: {}", candidates[0]));
    match device::Device::open_path(&candidates[0]) {
        Ok(device) => {
            win::print_line("открытие: OK (устройство закрыто, ничего не записано)");
            log::info(&format!("--self-test: открыт {}", device.path()));
            drop(device);
            win::print_line("самопроверка пройдена");
            0
        }
        Err(e) => {
            win::print_line(&format!("открытие: ОШИБКА — {e}"));
            log::error(&format!("--self-test: {e}"));
            1
        }
    }
}

/// Ищет папку сессии (маркер `vectorcut.json`) выше файла задания.
fn find_session_dir(job_path: &Path) -> Option<PathBuf> {
    let start = job_path.parent()?;
    for dir in start.ancestors().take(4) {
        if dir.join("vectorcut.json").is_file() {
            return Some(dir.to_path_buf());
        }
    }
    Some(start.to_path_buf())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn session_dir_search_prefers_marker() {
        let base = std::env::temp_dir().join(format!("vc-agent-main-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let jobs = base.join("jobs");
        std::fs::create_dir_all(&jobs).unwrap();
        std::fs::write(base.join("vectorcut.json"), b"{}").unwrap();
        let job = jobs.join("a.vcjob");
        std::fs::write(&job, b"{}").unwrap();

        let found = find_session_dir(&job).unwrap();
        assert_eq!(found, base);
        let _ = std::fs::remove_dir_all(&base);
    }
}

