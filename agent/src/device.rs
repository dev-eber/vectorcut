//! USB-транспорт: USBPRINT-интерфейс Graphtec, overlapped WriteFile.
//!
//! Устройство открывается на одно задание и закрывается сразу после него:
//! так его не держит агент, и Cutting Master может получить доступ.

use crate::log;
use crate::win::{self, HANDLE, OVERLAPPED};
use std::ffi::c_void;
use std::io;
use std::ptr;
use std::sync::atomic::{AtomicBool, Ordering};

/// Размер блока записи. Устройство само управляет потоком (NAK), поэтому
/// медленная запись — это нормально.
pub const CHUNK: usize = 16 * 1024;
pub const WRITE_TIMEOUT_MS: u32 = 30_000;
const PROBE_TIMEOUT_MS: u32 = 700;

/// FG-запрос делаем один раз за жизнь процесса, только для журнала.
static PROBED: AtomicBool = AtomicBool::new(false);

pub struct Device {
    handle: HANDLE,
    path: String,
}

impl Device {
    pub fn path(&self) -> &str {
        &self.path
    }

    pub fn open_path(path: &str) -> Result<Device, String> {
        let handle = open_handle(path).map_err(|e| format!("{e} (путь: {path})"))?;
        log::info(&format!("устройство открыто: {path}"));
        Ok(Device {
            handle,
            path: path.to_string(),
        })
    }

    /// Записывает payload чанками, затем один байт ETX. Успех — завершилась
    /// запись всех байтов, а не ответ устройства (чтение на CE6000 ненадёжно).
    pub fn transmit(&self, payload: &str) -> Result<usize, String> {
        if !PROBED.swap(true, Ordering::SeqCst) {
            match self.probe_firmware() {
                Some(fw) => log::info(&format!("FG: прошивка плоттера: {fw}")),
                None => log::info("FG: плоттер не ответил (не критично, чтение ненадёжно)"),
            }
        }

        let bytes = payload.as_bytes();
        log::info(&format!(
            "запись payload: {} байт, блок {CHUNK}, таймаут {WRITE_TIMEOUT_MS} мс",
            bytes.len()
        ));
        let written = self.write_all(bytes, WRITE_TIMEOUT_MS)?;
        self.write_all(&[0x03], WRITE_TIMEOUT_MS)?;
        // Без сброса буфера данные уходят к плоттеру только при закрытии порта:
        // команды «висят» до конца сеанса.
        unsafe {
            win::FlushFileBuffers(self.handle);
        }
        log::info(&format!("записано {written} байт + ETX"));
        Ok(written)
    }

    fn write_all(&self, data: &[u8], timeout_ms: u32) -> Result<usize, String> {
        if data.is_empty() {
            return Ok(0);
        }
        let event = new_event().map_err(|e| format!("CreateEventW: {e}"))?;
        let mut offset = 0usize;
        let mut block = 0usize;

        while offset < data.len() {
            let block_len = std::cmp::min(CHUNK, data.len() - offset);
            block += 1;
            let mut in_block = 0usize;

            while in_block < block_len {
                let start = offset + in_block;
                let len = block_len - in_block;
                let mut ov = OVERLAPPED::default();
                ov.hEvent = event.0;
                let mut written: u32 = 0;

                unsafe {
                    win::ResetEvent(event.0);
                }
                let ok = unsafe {
                    win::WriteFile(
                        self.handle,
                        data[start..].as_ptr() as *const c_void,
                        len as u32,
                        &mut written,
                        &mut ov,
                    )
                };

                let mut transferred: u32 = 0;
                if ok == 0 {
                    let err = io::Error::last_os_error();
                    if err.raw_os_error() != Some(win::ERROR_IO_PENDING as i32) {
                        return Err(format!("WriteFile, блок {block}: {err}"));
                    }
                    let wait = unsafe { win::WaitForSingleObject(event.0, timeout_ms) };
                    if wait != win::WAIT_OBJECT_0 {
                        unsafe {
                            win::CancelIoEx(self.handle, &mut ov);
                            let mut drained = 0u32;
                            win::GetOverlappedResult(self.handle, &mut ov, &mut drained, 1);
                        }
                        if wait == win::WAIT_TIMEOUT {
                            return Err(format!(
                                "таймаут записи ({timeout_ms} мс), блок {block}"
                            ));
                        }
                        return Err(format!(
                            "WaitForSingleObject, блок {block}: код {wait} (0x{wait:08X})"
                        ));
                    }
                    let gr = unsafe {
                        win::GetOverlappedResult(self.handle, &mut ov, &mut transferred, 0)
                    };
                    if gr == 0 {
                        let err = io::Error::last_os_error();
                        if err.raw_os_error() == Some(996) {
                            // ERROR_IO_INCOMPLETE: подождать ещё раз и получить итог.
                            unsafe {
                                win::WaitForSingleObject(event.0, timeout_ms);
                                win::GetOverlappedResult(
                                    self.handle,
                                    &mut ov,
                                    &mut transferred,
                                    1,
                                );
                            }
                        } else {
                            return Err(format!("GetOverlappedResult, блок {block}: {err}"));
                        }
                    }
                } else {
                    // Синхронное завершение: lpNumberOfBytesWritten достоверен.
                    transferred = written;
                }

                if transferred == 0 {
                    return Err(format!("запись блока {block} завершилась без байтов"));
                }
                if transferred as usize > len {
                    return Err(format!(
                        "WriteFile вернул больше запрошенного: {transferred} > {len}"
                    ));
                }
                in_block += transferred as usize;
            }

            offset += block_len;
        }

        Ok(offset)
    }

    /// Прочитать то, что уже лежит в буфере устройства (короткий таймаут).
    pub fn read_once(&self, timeout_ms: u32) -> Option<String> {
        let event = new_event().ok()?;
        let mut buf = [0u8; 256];
        let mut ov = OVERLAPPED::default();
        ov.hEvent = event.0;
        let mut read: u32 = 0;
        let ok = unsafe {
            win::ReadFile(
                self.handle,
                buf.as_mut_ptr() as *mut c_void,
                buf.len() as u32,
                &mut read,
                &mut ov,
            )
        };
        let mut transferred: u32 = 0;
        if ok == 0 {
            let err = io::Error::last_os_error();
            if err.raw_os_error() != Some(win::ERROR_IO_PENDING as i32) {
                return None;
            }
            let wait = unsafe { win::WaitForSingleObject(event.0, timeout_ms) };
            if wait != win::WAIT_OBJECT_0 {
                unsafe {
                    win::CancelIoEx(self.handle, &mut ov);
                    let mut drained = 0u32;
                    win::GetOverlappedResult(self.handle, &mut ov, &mut drained, 1);
                }
                return None;
            }
            if unsafe { win::GetOverlappedResult(self.handle, &mut ov, &mut transferred, 0) } == 0 {
                return None;
            }
        } else {
            transferred = read;
        }
        if transferred == 0 {
            return None;
        }
        Some(String::from_utf8_lossy(&buf[..transferred as usize]).to_string())
    }
    /// Любой безвредный запрос + ETX с ответом и таймаутом.
    pub fn query(&self, cmd: &str, timeout_ms: u32) -> Option<String> {
        // Перед запросом вычитываем «хвосты» прошлых ответов: иначе ответ
        // приходит от предыдущей команды.
        let _ = self.read_once(80);
        let mut frame = cmd.as_bytes().to_vec();
        frame.push(0x03);
        if self.write_all(&frame, WRITE_TIMEOUT_MS).is_err() {
            return None;
        }
        let event = new_event().ok()?;
        let mut buf = [0u8; 256];
        let mut ov = OVERLAPPED::default();
        ov.hEvent = event.0;
        let mut read: u32 = 0;

        let ok = unsafe {
            win::ReadFile(
                self.handle,
                buf.as_mut_ptr() as *mut c_void,
                buf.len() as u32,
                &mut read,
                &mut ov,
            )
        };

        let mut transferred: u32 = 0;
        if ok == 0 {
            let err = io::Error::last_os_error();
            if err.raw_os_error() != Some(win::ERROR_IO_PENDING as i32) {
                return None;
            }
            let wait = unsafe { win::WaitForSingleObject(event.0, timeout_ms) };
            if wait != win::WAIT_OBJECT_0 {
                unsafe {
                    win::CancelIoEx(self.handle, &mut ov);
                    let mut drained = 0u32;
                    win::GetOverlappedResult(self.handle, &mut ov, &mut drained, 1);
                }
                return None;
            }
            let gr = unsafe {
                win::GetOverlappedResult(self.handle, &mut ov, &mut transferred, 0)
            };
            if gr == 0 {
                return None;
            }
        } else {
            transferred = read;
        }

        if transferred == 0 {
            return None;
        }
        let raw = String::from_utf8_lossy(&buf[..transferred as usize]);
        let cleaned: String = raw
            .chars()
            .map(|c| if c.is_control() { ' ' } else { c })
            .collect();
        let cleaned = cleaned.trim().to_string();
        if cleaned.is_empty() {
            None
        } else {
            Some(cleaned)
        }
    }

    /// Необязательный безвредный запрос FG+ETX.
    fn probe_firmware(&self) -> Option<String> {
        self.query("FG", PROBE_TIMEOUT_MS)
    }
}

impl Drop for Device {
    fn drop(&mut self) {
        unsafe {
            win::CloseHandle(self.handle);
        }
        log::debug(&format!("устройство закрыто: {}", self.path));
    }
}

struct Event(HANDLE);

impl Drop for Event {
    fn drop(&mut self) {
        unsafe {
            win::CloseHandle(self.0);
        }
    }
}

fn new_event() -> io::Result<Event> {
    let handle = unsafe { win::CreateEventW(ptr::null_mut(), 1, 0, ptr::null()) };
    if handle.is_null() {
        Err(io::Error::last_os_error())
    } else {
        Ok(Event(handle))
    }
}

fn open_handle(path: &str) -> io::Result<HANDLE> {
    let path_w = win::wide(path);
    let handle = unsafe {
        win::CreateFileW(
            path_w.as_ptr(),
            win::GENERIC_READ | win::GENERIC_WRITE,
            0, // эксклюзивно
            ptr::null_mut(),
            win::OPEN_EXISTING,
            win::FILE_ATTRIBUTE_NORMAL | win::FILE_FLAG_OVERLAPPED,
            ptr::null_mut(),
        )
    };
    if handle == win::INVALID_HANDLE_VALUE || handle.is_null() {
        Err(io::Error::last_os_error())
    } else {
        Ok(handle)
    }
}

struct DevInfoList(HANDLE);

impl Drop for DevInfoList {
    fn drop(&mut self) {
        unsafe {
            win::SetupDiDestroyDeviceInfoList(self.0);
        }
    }
}

/// Все пути интерфейсов класса USBPRINT, установленных в системе.
pub fn usbprint_paths() -> io::Result<Vec<String>> {
    unsafe {
        let info = win::SetupDiGetClassDevsW(
            &win::USBPRINT_GUID,
            ptr::null(),
            ptr::null_mut(),
            win::DIGCF_PRESENT | win::DIGCF_DEVICEINTERFACE,
        );
        if info == win::INVALID_HANDLE_VALUE || info.is_null() {
            return Err(io::Error::last_os_error());
        }
        let _guard = DevInfoList(info);

        let mut out = Vec::new();
        let mut index: u32 = 0;

        loop {
            let mut data = win::SP_DEVICE_INTERFACE_DATA {
                cbSize: std::mem::size_of::<win::SP_DEVICE_INTERFACE_DATA>() as u32,
                InterfaceClassGuid: win::USBPRINT_GUID,
                Flags: 0,
                Reserved: 0,
            };
            let ok = win::SetupDiEnumDeviceInterfaces(
                info,
                ptr::null_mut(),
                &win::USBPRINT_GUID,
                index,
                &mut data,
            );
            if ok == 0 {
                let err = io::Error::last_os_error();
                if err.raw_os_error() == Some(win::ERROR_NO_MORE_ITEMS as i32) {
                    break;
                }
                return Err(err);
            }
            index += 1;

            let mut required: u32 = 0;
            win::SetupDiGetDeviceInterfaceDetailW(
                info,
                &mut data,
                ptr::null_mut(),
                0,
                &mut required,
                ptr::null_mut(),
            );
            if required < 6 {
                continue;
            }

            // Буфер: DWORD cbSize + UTF-16 путь. На x64 cbSize = 8.
            let words = required as usize / 2 + 2;
            let mut buf = vec![0u16; words];
            let cb_size: u32 = if cfg!(target_pointer_width = "64") { 8 } else { 6 };
            ptr::write_unaligned(buf.as_mut_ptr() as *mut u32, cb_size);

            let ok = win::SetupDiGetDeviceInterfaceDetailW(
                info,
                &mut data,
                buf.as_mut_ptr() as *mut c_void,
                required,
                &mut required,
                ptr::null_mut(),
            );
            if ok == 0 {
                log::warn(&format!(
                    "SetupDiGetDeviceInterfaceDetailW: {}",
                    io::Error::last_os_error()
                ));
                continue;
            }

            // Путь начинается с байта 4, то есть с индекса 2 в массиве u16.
            let path = win::from_wide_until_nul(&buf[2..]);
            if !path.is_empty() {
                out.push(path);
            }
            if index > 512 {
                break;
            }
        }

        Ok(out)
    }
}

/// Пути-кандидаты для VID/PID: сначала найденные SetupDi, затем (если пусто)
/// собранные из серийников в реестре — это и есть «последняя попытка».
pub fn resolve_paths(vid: &str, pid: &str) -> Result<Vec<String>, String> {
    let vid = normalize_hex(vid).ok_or_else(|| format!("неверный VID: {vid}"))?;
    let pid = normalize_hex(pid).ok_or_else(|| format!("неверный PID: {pid}"))?;

    let want_vid = format!("VID_{vid}");
    let want_pid = format!("PID_{pid}");
    let mut matches = Vec::new();

    match usbprint_paths() {
        Ok(paths) => {
            log::debug(&format!("интерфейсов USBPRINT: {}", paths.len()));
            for path in paths {
                let upper = path.to_ascii_uppercase();
                if upper.contains(&want_vid) && upper.contains(&want_pid) && !matches.contains(&path)
                {
                    matches.push(path);
                }
            }
        }
        Err(e) => log::warn(&format!("SetupDi: {e}")),
    }

    if matches.is_empty() {
        let serials = usb_serials(&vid, &pid);
        for serial in serials {
            let path = format!(
                r"\\?\USB#VID_{vid}&PID_{pid}#{serial}#{{{}}}",
                win::USBPRINT_GUID_STR
            );
            if !matches.contains(&path) {
                matches.push(path);
            }
        }
        if !matches.is_empty() {
            log::warn(&format!(
                "SetupDi не нашёл интерфейс — пробую пути из реестра: {}",
                matches.len()
            ));
        }
    }

    Ok(matches)
}

fn usb_serials(vid: &str, pid: &str) -> Vec<String> {
    let key = format!(r"SYSTEM\CurrentControlSet\Enum\USB\VID_{vid}&PID_{pid}");
    match win::enum_subkeys(win::HKEY_LOCAL_MACHINE, &key) {
        Ok(keys) => keys
            .into_iter()
            .filter(|s| !s.is_empty() && !s.starts_with('&'))
            .collect(),
        Err(e) => {
            log::debug(&format!("реестр {key}: {e}"));
            Vec::new()
        }
    }
}

/// Приводит VID/PID к виду `0B4D`: без 0x, верхний регистр, 4 цифры.
pub fn normalize_hex(raw: &str) -> Option<String> {
    let s = raw.trim();
    let s = s
        .strip_prefix("0x")
        .or_else(|| s.strip_prefix("0X"))
        .unwrap_or(s);
    if s.is_empty() || s.len() > 4 || !s.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let value = u16::from_str_radix(s, 16).ok()?;
    Some(format!("{value:04X}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hex_normalization() {
        assert_eq!(normalize_hex("0B4D"), Some("0B4D".to_string()));
        assert_eq!(normalize_hex("b4d"), Some("0B4D".to_string()));
        assert_eq!(normalize_hex("0x1122"), Some("1122".to_string()));
        assert_eq!(normalize_hex(" 0b4d "), Some("0B4D".to_string()));
        assert_eq!(normalize_hex(""), None);
        assert_eq!(normalize_hex("ZZZZ"), None);
        assert_eq!(normalize_hex("12345"), None);
    }
}


