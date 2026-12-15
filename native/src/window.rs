// Adapted design from maluramichael/poe2overlay src/game.rs (MIT).
// No process-memory reads, graphics hooks or game input simulation.
use crate::{interaction, publish, Runtime};
use std::thread;
use std::time::Duration;
use tauri::{Manager, PhysicalPosition, WebviewWindow};
use windows::core::HSTRING;
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::Graphics::Gdi::ClientToScreen;
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowW, GetClientRect, GetForegroundWindow, IsIconic,
};

pub fn game_window() -> Option<HWND> {
    let title = HSTRING::from(
        std::env::var("EXILE_LENS_TEST_WINDOW").unwrap_or_else(|_| "Path of Exile 2".into()),
    );
    unsafe { FindWindowW(None, &title) }.ok()
}

pub fn start(app: tauri::AppHandle, win: WebviewWindow) {
    thread::spawn(move || {
        let mut previous_rect: Option<RECT> = None;
        let mut previous_size = None;
        let mut previous_game = None;
        loop {
            let request = crate::paths::root().join("state/overlay-show.request");
            if take_show_request(&request) {
                let _ = crate::native_action(app.clone(), "show".into(), None);
            }
            let game = game_window();
            if previous_game != Some(game.is_some()) {
                let guide = app.state::<Runtime>().0.lock().unwrap().guide;
                let _ = interaction::configure(&win, guide, game.is_some());
                previous_game = Some(game.is_some());
            }
            let mut rect = RECT::default();
            let mut origin = POINT::default();
            let has_rect = game.is_some_and(|hwnd| {
                unsafe { GetClientRect(hwnd, &mut rect) }.is_ok()
                    && unsafe { ClientToScreen(hwnd, &mut origin) }.as_bool()
                    && rect.right > 0
                    && rect.bottom > 0
            });
            if has_rect {
                rect.right += origin.x;
                rect.bottom += origin.y;
                rect.left = origin.x;
                rect.top = origin.y;
            }
            let fg = unsafe { GetForegroundWindow() };
            let own = win
                .hwnd()
                .ok()
                .is_some_and(|h| h.0 as isize == fg.0 as isize);
            let foreground =
                game.is_some_and(|g| (g == fg || own) && !unsafe { IsIconic(g) }.as_bool());
            let (show, changed) = {
                let state = app.state::<Runtime>();
                let mut s = state.0.lock().unwrap();
                let want = !s.hidden_by_user
                    && if game.is_some() {
                        foreground && has_rect
                    } else {
                        s.desktop_preview
                    };
                let changed = s.game_detected != game.is_some()
                    || s.game_foreground != foreground
                    || s.visible != want;
                s.game_detected = game.is_some();
                s.game_foreground = foreground;
                s.visible = want;
                (want, changed)
            };
            let current_size = win.outer_size().ok();
            if has_rect && (previous_rect != Some(rect) || previous_size != current_size) {
                if let (Ok(size), Ok(position)) = (win.outer_size(), win.outer_position()) {
                    let (x, y) = if let Some(old) = previous_rect {
                        (
                            position.x + rect.left - old.left,
                            position.y + rect.top - old.top,
                        )
                    } else {
                        (rect.right - size.width as i32 - 24, rect.top + 80)
                    };
                    let x = x.clamp(rect.left, (rect.right - size.width as i32).max(rect.left));
                    let y = y.clamp(rect.top, (rect.bottom - size.height as i32).max(rect.top));
                    let _ = win.set_position(PhysicalPosition::new(x, y));
                }
                previous_rect = Some(rect);
                previous_size = current_size;
            } else if !has_rect {
                previous_rect = None;
            }
            if changed {
                let _ = if show { win.show() } else { win.hide() };
                publish(&app);
                // Local diagnostics contain only this overlay's mode and observed game window state.
                let snapshot = app.state::<Runtime>().0.lock().unwrap().clone();
                if let Ok(bytes) = serde_json::to_vec_pretty(&snapshot) {
                    let _ = std::fs::write(
                        crate::paths::root().join("state/overlay-observation.json"),
                        bytes,
                    );
                }
            }
            thread::sleep(Duration::from_millis(if game.is_some() {
                200
            } else {
                1000
            }));
        }
    });
}

fn take_show_request(path: &std::path::Path) -> bool {
    use std::io::Read;
    let Ok(file) = std::fs::File::open(path) else {
        return false;
    };
    let mut request = String::new();
    if file.take(64).read_to_string(&mut request).is_err() || request.trim() != "show" {
        return false;
    }
    std::fs::remove_file(path).is_ok()
}

#[cfg(test)]
mod tests {
    #[test]
    fn reopen_requests_are_consumed_once_and_cannot_run_other_commands() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path = std::env::temp_dir().join(format!("exile-show-{stamp}.request"));
        std::fs::write(&path, "show\n").unwrap();
        assert!(super::take_show_request(&path));
        assert!(!super::take_show_request(&path));
        std::fs::write(&path, "quit").unwrap();
        assert!(!super::take_show_request(&path));
        std::fs::remove_file(path).unwrap();
    }
}
