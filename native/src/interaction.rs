//! Input policy for our own window only. Never activates, injects into, or hooks the game.
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use tauri::{Manager, PhysicalPosition, WebviewWindow};
use windows::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM},
    UI::{
        Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::{GetCursorPos, MA_NOACTIVATE, WM_MOUSEACTIVATE, WM_NCDESTROY},
    },
};

static PROTECTED: AtomicBool = AtomicBool::new(true);
static DRAG: Mutex<Option<(POINT, POINT)>> = Mutex::new(None);
const SUBCLASS_ID: usize = 0x45584c;

pub fn size(guide: bool, collapsed: bool) -> (f64, f64) {
    if collapsed {
        (300.0, 38.0)
    } else if guide {
        (300.0, 260.0)
    } else {
        (460.0, 650.0)
    }
}
pub fn protect(guide: bool, game_present: bool) -> bool {
    guide || game_present
}

unsafe extern "system" fn input_policy(
    hwnd: HWND,
    msg: u32,
    wp: WPARAM,
    lp: LPARAM,
    _: usize,
    _: usize,
) -> LRESULT {
    if msg == WM_MOUSEACTIVATE && PROTECTED.load(Ordering::Relaxed) {
        // Deliver the click without activating our top-level window.
        return LRESULT(MA_NOACTIVATE as isize);
    }
    if msg == WM_NCDESTROY {
        unsafe {
            let _ = RemoveWindowSubclass(hwnd, Some(input_policy), SUBCLASS_ID);
        }
    }
    unsafe { DefSubclassProc(hwnd, msg, wp, lp) }
}

pub fn install(win: &WebviewWindow) -> Result<(), String> {
    let hwnd = win.hwnd().map_err(|e| e.to_string())?;
    // Called from setup on this window's UI thread, after WebView2 installs its own handlers.
    if !unsafe { SetWindowSubclass(HWND(hwnd.0), Some(input_policy), SUBCLASS_ID, 0) }.as_bool() {
        return Err("Could not install overlay mouse activation policy".into());
    }
    win.set_focusable(false).map_err(|e| e.to_string())
}
pub fn configure(win: &WebviewWindow, guide: bool, game_present: bool) -> Result<(), String> {
    let protected = protect(guide, game_present);
    PROTECTED.store(protected, Ordering::Relaxed);
    win.set_focusable(!protected).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn drag_overlay(app: tauri::AppHandle, phase: String) -> Result<(), String> {
    let win = app
        .get_webview_window("overlay")
        .ok_or("Overlay unavailable")?;
    let mut origin = DRAG.lock().map_err(|e| e.to_string())?;
    match phase.as_str() {
        "start" => {
            let mut cursor = POINT::default();
            unsafe { GetCursorPos(&mut cursor) }.map_err(|e| e.to_string())?;
            let p = win.outer_position().map_err(|e| e.to_string())?;
            *origin = Some((cursor, POINT { x: p.x, y: p.y }));
        }
        "move" => {
            if let Some((start, p)) = *origin {
                let mut cursor = POINT::default();
                unsafe { GetCursorPos(&mut cursor) }.map_err(|e| e.to_string())?;
                win.set_position(PhysicalPosition::new(
                    p.x + cursor.x - start.x,
                    p.y + cursor.y - start.y,
                ))
                .map_err(|e| e.to_string())?;
            }
        }
        "end" => *origin = None,
        _ => return Err("Unknown drag phase".into()),
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn gameplay_never_enables_activation_and_guide_stays_small() {
        for guide in [true, false] {
            assert!(protect(guide, true));
        }
        assert!(protect(true, false));
        assert!(!protect(false, false));
        let (w, h) = size(true, false);
        assert!(w * h < 480.0 * 680.0 / 4.0);
        assert_eq!(size(true, true), size(false, true));
    }
}
