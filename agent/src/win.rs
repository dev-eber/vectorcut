//! Минимальный рукописный FFI к Win32.
//!
//! Используются только kernel32, advapi32 и setupapi — чтобы не тянуть
//! тяжёлый крейт `windows` и оставить одну зависимость (`serde_json`).

#![allow(non_snake_case, non_camel_case_types, dead_code)]

use std::ffi::c_void;
use std::io;
use std::path::PathBuf;
use std::ptr;

pub type HANDLE = *mut c_void;
pub type BOOL = i32;
pub type DWORD = u32;
pub type LPCWSTR = *const u16;

pub const INVALID_HANDLE_VALUE: HANDLE = -1isize as HANDLE;

pub const GENERIC_READ: DWORD = 0x8000_0000;
pub const GENERIC_WRITE: DWORD = 0x4000_0000;
pub const FILE_SHARE_READ: DWORD = 0x0000_0001;
pub const FILE_SHARE_WRITE: DWORD = 0x0000_0002;
pub const OPEN_EXISTING: DWORD = 3;
pub const FILE_ATTRIBUTE_NORMAL: DWORD = 0x0000_0080;
pub const FILE_FLAG_OVERLAPPED: DWORD = 0x4000_0000;

pub const STD_OUTPUT_HANDLE: DWORD = -11i32 as DWORD;
pub const FILE_TYPE_CHAR: DWORD = 2;
pub const ATTACH_PARENT_PROCESS: DWORD = -1i32 as DWORD;

pub const ERROR_FILE_NOT_FOUND: DWORD = 2;
pub const ERROR_INSUFFICIENT_BUFFER: DWORD = 122;
pub const ERROR_ALREADY_EXISTS: DWORD = 183;
pub const ERROR_NO_MORE_ITEMS: DWORD = 259;
pub const ERROR_IO_PENDING: DWORD = 997;

pub const WAIT_OBJECT_0: DWORD = 0;
pub const WAIT_TIMEOUT: DWORD = 258;
pub const WAIT_FAILED: DWORD = 0xFFFF_FFFF;

pub const DIGCF_PRESENT: DWORD = 0x2;
pub const DIGCF_DEVICEINTERFACE: DWORD = 0x10;

pub const HKEY_CURRENT_USER: HANDLE = 0x80000001usize as HANDLE;
pub const HKEY_LOCAL_MACHINE: HANDLE = 0x80000002usize as HANDLE;
pub const KEY_QUERY_VALUE: DWORD = 0x0001;
pub const KEY_SET_VALUE: DWORD = 0x0002;
pub const KEY_READ: DWORD = 0x20019;
pub const REG_SZ: DWORD = 1;
pub const REG_OPTION_NON_VOLATILE: DWORD = 0;

pub const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
pub const USBPRINT_GUID_STR: &str = "28d78fad-5a12-11d1-ae5b-0000f803a8c2";

#[repr(C)]
#[derive(Clone, Copy)]
pub struct GUID {
    pub Data1: u32,
    pub Data2: u16,
    pub Data3: u16,
    pub Data4: [u8; 8],
}

impl GUID {
    pub const fn new(d1: u32, d2: u16, d3: u16, d4: [u8; 8]) -> GUID {
        GUID {
            Data1: d1,
            Data2: d2,
            Data3: d3,
            Data4: d4,
        }
    }
}

/// Интерфейс USBPRINT: {28d78fad-5a12-11d1-ae5b-0000f803a8c2}
pub const USBPRINT_GUID: GUID = GUID::new(
    0x28d7_8fad,
    0x5a12,
    0x11d1,
    [0xae, 0x5b, 0x00, 0x00, 0xf8, 0x03, 0xa8, 0xc2],
);

#[repr(C)]
#[derive(Clone, Copy)]
pub struct SYSTEMTIME {
    pub wYear: u16,
    pub wMonth: u16,
    pub wDayOfWeek: u16,
    pub wDay: u16,
    pub wHour: u16,
    pub wMinute: u16,
    pub wSecond: u16,
    pub wMilliseconds: u16,
}

impl Default for SYSTEMTIME {
    fn default() -> Self {
        SYSTEMTIME {
            wYear: 0,
            wMonth: 0,
            wDayOfWeek: 0,
            wDay: 0,
            wHour: 0,
            wMinute: 0,
            wSecond: 0,
            wMilliseconds: 0,
        }
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct TIME_ZONE_INFORMATION {
    pub Bias: i32,
    pub StandardName: [u16; 32],
    pub StandardDate: SYSTEMTIME,
    pub StandardBias: i32,
    pub DaylightName: [u16; 32],
    pub DaylightDate: SYSTEMTIME,
    pub DaylightBias: i32,
}

impl Default for TIME_ZONE_INFORMATION {
    fn default() -> Self {
        TIME_ZONE_INFORMATION {
            Bias: 0,
            StandardName: [0; 32],
            StandardDate: SYSTEMTIME::default(),
            StandardBias: 0,
            DaylightName: [0; 32],
            DaylightDate: SYSTEMTIME::default(),
            DaylightBias: 0,
        }
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct OVERLAPPED {
    pub Internal: usize,
    pub InternalHigh: usize,
    pub Offset: u32,
    pub OffsetHigh: u32,
    pub hEvent: HANDLE,
}

impl Default for OVERLAPPED {
    fn default() -> Self {
        OVERLAPPED {
            Internal: 0,
            InternalHigh: 0,
            Offset: 0,
            OffsetHigh: 0,
            hEvent: ptr::null_mut(),
        }
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct SP_DEVICE_INTERFACE_DATA {
    pub cbSize: DWORD,
    pub InterfaceClassGuid: GUID,
    pub Flags: DWORD,
    pub Reserved: usize,
}

#[link(name = "kernel32")]
extern "system" {
    pub fn CreateFileW(
        lpFileName: LPCWSTR,
        dwDesiredAccess: DWORD,
        dwShareMode: DWORD,
        lpSecurityAttributes: *mut c_void,
        dwCreationDisposition: DWORD,
        dwFlagsAndAttributes: DWORD,
        hTemplateFile: HANDLE,
    ) -> HANDLE;

    pub fn WriteFile(
        hFile: HANDLE,
        lpBuffer: *const c_void,
        nNumberOfBytesToWrite: DWORD,
        lpNumberOfBytesWritten: *mut DWORD,
        lpOverlapped: *mut OVERLAPPED,
    ) -> BOOL;

    pub fn FlushFileBuffers(hFile: HANDLE) -> BOOL;
    pub fn ReadFile(
        hFile: HANDLE,
        lpBuffer: *mut c_void,
        nNumberOfBytesToRead: DWORD,
        lpNumberOfBytesRead: *mut DWORD,
        lpOverlapped: *mut OVERLAPPED,
    ) -> BOOL;

    pub fn GetOverlappedResult(
        hFile: HANDLE,
        lpOverlapped: *mut OVERLAPPED,
        lpNumberOfBytesTransferred: *mut DWORD,
        bWait: BOOL,
    ) -> BOOL;

    pub fn CreateEventW(
        lpEventAttributes: *mut c_void,
        bManualReset: BOOL,
        bInitialState: BOOL,
        lpName: LPCWSTR,
    ) -> HANDLE;

    pub fn ResetEvent(hEvent: HANDLE) -> BOOL;
    pub fn WaitForSingleObject(hHandle: HANDLE, dwMilliseconds: DWORD) -> DWORD;
    pub fn CloseHandle(hObject: HANDLE) -> BOOL;

    pub fn CreateMutexW(
        lpMutexAttributes: *mut c_void,
        bInitialOwner: BOOL,
        lpName: LPCWSTR,
    ) -> HANDLE;

    pub fn GetLastError() -> DWORD;
    pub fn GetLocalTime(lpSystemTime: *mut SYSTEMTIME);
    pub fn GetTimeZoneInformation(lpTimeZoneInformation: *mut TIME_ZONE_INFORMATION) -> DWORD;
    pub fn GetModuleFileNameW(hModule: *mut c_void, lpFilename: *mut u16, nSize: DWORD) -> DWORD;
    pub fn GetStdHandle(nStdHandle: DWORD) -> HANDLE;
    pub fn GetFileType(hFile: HANDLE) -> DWORD;

    pub fn WriteConsoleW(
        hConsoleOutput: HANDLE,
        lpBuffer: *const u16,
        nNumberOfCharsToWrite: DWORD,
        lpNumberOfCharsWritten: *mut DWORD,
        lpReserved: *mut c_void,
    ) -> BOOL;

    pub fn AttachConsole(dwProcessId: DWORD) -> BOOL;
    pub fn CancelIoEx(hFile: HANDLE, lpOverlapped: *mut OVERLAPPED) -> BOOL;
}

#[link(name = "advapi32")]
extern "system" {
    pub fn RegCreateKeyExW(
        hKey: HANDLE,
        lpSubKey: LPCWSTR,
        Reserved: DWORD,
        lpClass: *mut u16,
        dwOptions: DWORD,
        samDesired: DWORD,
        lpSecurityAttributes: *mut c_void,
        phkResult: *mut HANDLE,
        lpdwDisposition: *mut DWORD,
    ) -> i32;

    pub fn RegSetValueExW(
        hKey: HANDLE,
        lpValueName: LPCWSTR,
        Reserved: DWORD,
        dwType: DWORD,
        lpData: *const u8,
        cbData: DWORD,
    ) -> i32;

    pub fn RegDeleteValueW(hKey: HANDLE, lpValueName: LPCWSTR) -> i32;

    pub fn RegOpenKeyExW(
        hKey: HANDLE,
        lpSubKey: LPCWSTR,
        ulOptions: DWORD,
        samDesired: DWORD,
        phkResult: *mut HANDLE,
    ) -> i32;

    pub fn RegEnumKeyExW(
        hKey: HANDLE,
        dwIndex: DWORD,
        lpName: *mut u16,
        lpcchName: *mut DWORD,
        lpReserved: *mut DWORD,
        lpClass: *mut u16,
        lpcchClass: *mut DWORD,
        lpftLastWriteTime: *mut c_void,
    ) -> i32;

    pub fn RegCloseKey(hKey: HANDLE) -> i32;
}

#[link(name = "setupapi")]
extern "system" {
    pub fn SetupDiGetClassDevsW(
        ClassGuid: *const GUID,
        Enumerator: LPCWSTR,
        hwndParent: *mut c_void,
        Flags: DWORD,
    ) -> HANDLE;

    pub fn SetupDiEnumDeviceInterfaces(
        DeviceInfoSet: HANDLE,
        DeviceInfoData: *mut c_void,
        InterfaceClassGuid: *const GUID,
        MemberIndex: DWORD,
        DeviceInterfaceData: *mut SP_DEVICE_INTERFACE_DATA,
    ) -> BOOL;

    pub fn SetupDiGetDeviceInterfaceDetailW(
        DeviceInfoSet: HANDLE,
        DeviceInterfaceData: *mut SP_DEVICE_INTERFACE_DATA,
        DeviceInterfaceDetailData: *mut c_void,
        DeviceInterfaceDetailDataSize: DWORD,
        RequiredSize: *mut DWORD,
        DeviceInfoData: *mut c_void,
    ) -> BOOL;

    pub fn SetupDiDestroyDeviceInfoList(DeviceInfoSet: HANDLE) -> BOOL;
}

/// UTF-16 с завершающим нулём.
pub fn wide(s: &str) -> Vec<u16> {
    let mut v: Vec<u16> = s.encode_utf16().collect();
    v.push(0);
    v
}

/// Читает UTF-16 строку до нуля.
pub fn from_wide_until_nul(buf: &[u16]) -> String {
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    String::from_utf16_lossy(&buf[..end])
}

pub fn last_os_error() -> io::Error {
    io::Error::last_os_error()
}

pub fn error_code() -> u32 {
    unsafe { GetLastError() }
}

// ---------------------------------------------------------------------------
// Консоль: нужна только для --send / --self-test / --install / --uninstall.
// Агент без аргументов консоли не касается (подсистема windows).
// ---------------------------------------------------------------------------

fn init_console() -> HANDLE {
    unsafe {
        let mut h = GetStdHandle(STD_OUTPUT_HANDLE);
        if h.is_null() || h == INVALID_HANDLE_VALUE {
            if AttachConsole(ATTACH_PARENT_PROCESS) != 0 {
                h = GetStdHandle(STD_OUTPUT_HANDLE);
            }
            if h.is_null() || h == INVALID_HANDLE_VALUE {
                let name = wide("CONOUT$");
                h = CreateFileW(
                    name.as_ptr(),
                    GENERIC_READ | GENERIC_WRITE,
                    FILE_SHARE_READ | FILE_SHARE_WRITE,
                    ptr::null_mut(),
                    OPEN_EXISTING,
                    0,
                    ptr::null_mut(),
                );
            }
        }
        h
    }
}

/// Печать строки в stdout. В консоли — через WriteConsoleW (корректная
/// кириллица), при перенаправлении — UTF-8 через WriteFile.
pub fn print_line(text: &str) {
    let handle = *CONSOLE.get_or_init(|| init_console() as usize) as HANDLE;
    if handle.is_null() || handle == INVALID_HANDLE_VALUE {
        return;
    }
    let mut line = String::with_capacity(text.len() + 2);
    line.push_str(text);
    line.push_str("\r\n");

    unsafe {
        if GetFileType(handle) == FILE_TYPE_CHAR {
            let w: Vec<u16> = line.encode_utf16().collect();
            let mut written: DWORD = 0;
            WriteConsoleW(handle, w.as_ptr(), w.len() as DWORD, &mut written, ptr::null_mut());
        } else {
            let mut written: DWORD = 0;
            WriteFile(
                handle,
                line.as_bytes().as_ptr() as *const c_void,
                line.len() as DWORD,
                &mut written,
                ptr::null_mut(),
            );
        }
    }
}

static CONSOLE: std::sync::OnceLock<usize> = std::sync::OnceLock::new();

pub fn exe_path() -> Option<PathBuf> {
    let mut buf = vec![0u16; 32_768];
    let n = unsafe { GetModuleFileNameW(ptr::null_mut(), buf.as_mut_ptr(), buf.len() as DWORD) };
    if n == 0 {
        return None;
    }
    Some(PathBuf::from(String::from_utf16_lossy(&buf[..n as usize])))
}

// ---------------------------------------------------------------------------
// Один экземпляр агента
// ---------------------------------------------------------------------------

pub struct Singleton {
    handle: HANDLE,
}

impl Drop for Singleton {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.handle);
        }
    }
}

pub enum SingletonResult {
    Acquired(Singleton),
    AlreadyRunning,
    Failed(io::Error),
}

pub fn acquire_singleton(name: &str) -> SingletonResult {
    let name_w = wide(name);
    unsafe {
        let handle = CreateMutexW(ptr::null_mut(), 0, name_w.as_ptr());
        if handle.is_null() {
            return SingletonResult::Failed(io::Error::last_os_error());
        }
        if GetLastError() == ERROR_ALREADY_EXISTS {
            CloseHandle(handle);
            SingletonResult::AlreadyRunning
        } else {
            SingletonResult::Acquired(Singleton { handle })
        }
    }
}

// ---------------------------------------------------------------------------
// Автозапуск (HKCU\...\Run)
// ---------------------------------------------------------------------------

pub fn set_run_entry(name: &str, command: &str) -> io::Result<()> {
    unsafe {
        let sub = wide(RUN_KEY);
        let mut key: HANDLE = ptr::null_mut();
        let mut disposition: DWORD = 0;
        let rc = RegCreateKeyExW(
            HKEY_CURRENT_USER,
            sub.as_ptr(),
            0,
            ptr::null_mut(),
            REG_OPTION_NON_VOLATILE,
            KEY_SET_VALUE | KEY_QUERY_VALUE,
            ptr::null_mut(),
            &mut key,
            &mut disposition,
        );
        if rc != 0 {
            return Err(io::Error::from_raw_os_error(rc));
        }
        let name_w = wide(name);
        let value_w = wide(command);
        let bytes = (value_w.len() * 2) as DWORD;
        let rc = RegSetValueExW(
            key,
            name_w.as_ptr(),
            0,
            REG_SZ,
            value_w.as_ptr() as *const u8,
            bytes,
        );
        RegCloseKey(key);
        if rc != 0 {
            return Err(io::Error::from_raw_os_error(rc));
        }
        Ok(())
    }
}

/// Возвращает Ok(true), если запись была и удалена; Ok(false), если её не было.
pub fn delete_run_entry(name: &str) -> io::Result<bool> {
    unsafe {
        let sub = wide(RUN_KEY);
        let mut key: HANDLE = ptr::null_mut();
        let rc = RegOpenKeyExW(
            HKEY_CURRENT_USER,
            sub.as_ptr(),
            0,
            KEY_SET_VALUE,
            &mut key,
        );
        if rc == ERROR_FILE_NOT_FOUND as i32 {
            return Ok(false);
        }
        if rc != 0 {
            return Err(io::Error::from_raw_os_error(rc));
        }
        let name_w = wide(name);
        let rc = RegDeleteValueW(key, name_w.as_ptr());
        RegCloseKey(key);
        if rc == 0 {
            Ok(true)
        } else if rc == ERROR_FILE_NOT_FOUND as i32 {
            Ok(false)
        } else {
            Err(io::Error::from_raw_os_error(rc))
        }
    }
}

/// Имена подразделов ключа реестра (для поиска серийника USB-устройства).
pub fn enum_subkeys(root: HANDLE, subkey: &str) -> io::Result<Vec<String>> {
    unsafe {
        let sub = wide(subkey);
        let mut key: HANDLE = ptr::null_mut();
        let rc = RegOpenKeyExW(root, sub.as_ptr(), 0, KEY_READ, &mut key);
        if rc != 0 {
            return Err(io::Error::from_raw_os_error(rc));
        }
        let mut out = Vec::new();
        let mut index: DWORD = 0;
        loop {
            let mut name = vec![0u16; 512];
            let mut len: DWORD = 512;
            let rc = RegEnumKeyExW(
                key,
                index,
                name.as_mut_ptr(),
                &mut len,
                ptr::null_mut(),
                ptr::null_mut(),
                ptr::null_mut(),
                ptr::null_mut(),
            );
            if rc == ERROR_NO_MORE_ITEMS as i32 {
                break;
            }
            if rc != 0 {
                RegCloseKey(key);
                return Err(io::Error::from_raw_os_error(rc));
            }
            out.push(String::from_utf16_lossy(&name[..len as usize]));
            index += 1;
            if index > 4096 {
                break;
            }
        }
        RegCloseKey(key);
        Ok(out)
    }
}
