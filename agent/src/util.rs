//! Общие файловые помощники: атомарная запись, перенос файлов, BOM.

use std::fs;
use std::path::{Path, PathBuf};
use std::thread;
use std::time::Duration;

/// Убирает UTF-8 BOM, если он есть.
pub fn strip_bom(data: &[u8]) -> &[u8] {
    if data.starts_with(&[0xEF, 0xBB, 0xBF]) {
        &data[3..]
    } else {
        data
    }
}

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_os_string();
    name.push(suffix);
    PathBuf::from(name)
}

/// Атомарная запись: пишем во временный файл рядом и переименовываем поверх.
/// На Windows `rename` использует MoveFileExW с REPLACE_EXISTING, поэтому
/// читатель видит либо старый, либо новый файл целиком.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| format!("некорректный путь: {}", path.display()))?;
    fs::create_dir_all(parent).map_err(|e| format!("каталог {}: {e}", parent.display()))?;

    let tmp = with_suffix(path, ".tmp");
    let _ = fs::remove_file(&tmp);
    fs::write(&tmp, bytes).map_err(|e| format!("запись {}: {e}", tmp.display()))?;

    let mut last = String::new();
    for attempt in 0..6u32 {
        match fs::rename(&tmp, path) {
            Ok(()) => return Ok(()),
            Err(e) => {
                last = e.to_string();
                // Файл может быть кратко занят читателем — повторяем.
                thread::sleep(Duration::from_millis(20 + attempt as u64 * 20));
            }
        }
    }
    let _ = fs::remove_file(&tmp);
    Err(format!(
        "переименование {} → {}: {last}",
        tmp.display(),
        path.display()
    ))
}

/// Переносит файл в каталог `dest_dir`, не затирая существующие имена.
/// Сначала пробует rename, затем copy+delete.
pub fn move_unique(src: &Path, dest_dir: &Path) -> Result<PathBuf, String> {
    fs::create_dir_all(dest_dir).map_err(|e| format!("каталог {}: {e}", dest_dir.display()))?;

    let file_name = src
        .file_name()
        .ok_or_else(|| format!("некорректное имя файла: {}", src.display()))?;
    let mut target = dest_dir.join(file_name);

    if target.exists() {
        let stem = src
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "job".to_string());
        let ext = src.extension().map(|s| s.to_string_lossy().to_string());
        let mut chosen = None;
        for i in 1..10_000u32 {
            let name = match &ext {
                Some(ext) => format!("{stem}-{i}.{ext}"),
                None => format!("{stem}-{i}"),
            };
            let candidate = dest_dir.join(name);
            if !candidate.exists() {
                chosen = Some(candidate);
                break;
            }
        }
        target = chosen.ok_or_else(|| {
            format!(
                "не удалось подобрать свободное имя в {}",
                dest_dir.display()
            )
        })?;
    }

    match fs::rename(src, &target) {
        Ok(()) => Ok(target),
        Err(rename_err) => {
            // Другой том, занятость файла и т.п. — копируем и удаляем.
            fs::copy(src, &target).map_err(|e| {
                format!(
                    "перенос {} → {} (rename: {rename_err}; copy: {e})",
                    src.display(),
                    target.display()
                )
            })?;
            fs::remove_file(src).map_err(|e| {
                format!(
                    "файл скопирован в {}, но исходный не удалён: {e}",
                    target.display()
                )
            })?;
            Ok(target)
        }
    }
}

/// Имя файла без расширения — для статуса, если jobId не разобрался.
pub fn file_stem(path: &Path) -> String {
    path.file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default()
}
