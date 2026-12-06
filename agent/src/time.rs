//! Локальное время в формате RFC3339 с реальным смещением часового пояса.

use crate::win;

pub fn now_local_rfc3339() -> String {
    let mut st = win::SYSTEMTIME::default();
    unsafe {
        win::GetLocalTime(&mut st);
    }
    let offset = local_offset_minutes();
    let sign = if offset >= 0 { '+' } else { '-' };
    let abs = offset.abs();
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}{}{:02}:{:02}",
        st.wYear,
        st.wMonth,
        st.wDay,
        st.wHour,
        st.wMinute,
        st.wSecond,
        sign,
        abs / 60,
        abs % 60
    )
}

/// Смещение локального времени от UTC в минутах (Минск: +180).
fn local_offset_minutes() -> i32 {
    let mut tz = win::TIME_ZONE_INFORMATION::default();
    let rc = unsafe { win::GetTimeZoneInformation(&mut tz) };
    if rc == 0xFFFF_FFFF {
        return 0;
    }
    // TIME_ZONE_ID_DAYLIGHT == 2
    let extra = if rc == 2 {
        tz.DaylightBias
    } else {
        tz.StandardBias
    };
    // Bias — минуты к западу от UTC, поэтому знак обратный.
    -(tz.Bias + extra)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn format_is_rfc3339_like() {
        let s = now_local_rfc3339();
        assert_eq!(s.len(), 25, "неожиданная длина: {s}");
        assert_eq!(&s[4..5], "-");
        assert_eq!(&s[7..8], "-");
        assert_eq!(&s[10..11], "T");
        assert_eq!(&s[13..14], ":");
        assert_eq!(&s[16..17], ":");
        let zone = &s[19..20];
        assert!(zone == "+" || zone == "-", "нет смещения: {s}");
        assert_eq!(&s[22..23], ":");
    }
}
