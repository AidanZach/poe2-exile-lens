#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod bridge;
mod file_picker;
mod interaction;
mod paths;
mod shutdown;
mod window;

use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ViewState {
    compact: bool,
    guide: bool,
    click_through: bool,
    opacity: f64,
    visible: bool,
    hidden_by_user: bool,
    game_detected: bool,
    game_foreground: bool,
    desktop_preview: bool,
    hotkey_errors: Vec<String>,
    closing: bool,
    shutdown_error: Option<String>,
}
impl Default for ViewState {
    fn default() -> Self {
        Self {
            compact: false,
            guide: true,
            click_through: false,
            opacity: 0.96,
            visible: true,
            hidden_by_user: false,
            game_detected: false,
            game_foreground: false,
            desktop_preview: true,
            hotkey_errors: Vec::new(),
            closing: false,
            shutdown_error: None,
        }
    }
}
pub struct Runtime(pub Mutex<ViewState>);
fn state_file() -> std::path::PathBuf {
    paths::root().join("state/overlay.json")
}
fn publish(app: &tauri::AppHandle) {
    let snapshot = app.state::<Runtime>().0.lock().unwrap().clone();
    let _ = app.emit("overlay-state", &snapshot);
}
fn save(app: &tauri::AppHandle) {
    let snapshot = app.state::<Runtime>().0.lock().unwrap().clone();
    if let Ok(json) = serde_json::to_vec_pretty(&snapshot) {
        let _ = std::fs::write(state_file(), json);
    }
}

#[tauri::command]
fn native_state(app: tauri::AppHandle) -> ViewState {
    app.state::<Runtime>().0.lock().unwrap().clone()
}

#[tauri::command]
fn native_action(app: tauri::AppHandle, action: String, value: Option<f64>) -> Result<(), String> {
    if action == "quit" {
        shutdown::begin(app);
        return Ok(());
    }
    if app.state::<Runtime>().0.lock().unwrap().closing {
        return Err("Exile Lens is closing after active work finishes".into());
    }
    let win = app
        .get_webview_window("overlay")
        .ok_or("Overlay window unavailable")?;
    match action.as_str() {
        "show" => {
            {
                let state = app.state::<Runtime>();
                let mut s = state.0.lock().unwrap();
                s.hidden_by_user = false;
                s.click_through = false;
                s.desktop_preview = true;
            }
            win.set_ignore_cursor_events(false)
                .map_err(|e| e.to_string())?;
            win.unminimize().map_err(|e| e.to_string())?;
            win.show().map_err(|e| e.to_string())?;
        }
        "hide" => {
            app.state::<Runtime>().0.lock().unwrap().hidden_by_user = true;
            win.hide().map_err(|e| e.to_string())?;
        }
        "toggle" => {
            let show = {
                let state = app.state::<Runtime>();
                let mut s = state.0.lock().unwrap();
                let show = s.hidden_by_user || !s.visible;
                s.hidden_by_user = !show;
                if show {
                    s.click_through = false;
                }
                show
            };
            if show {
                win.set_ignore_cursor_events(false)
                    .map_err(|e| e.to_string())?;
                win.show().map_err(|e| e.to_string())?;
                // Showing the guide never takes keyboard focus away from POE2.
            } else {
                win.hide().map_err(|e| e.to_string())?;
            }
        }
        "compact" => {
            {
                let state = app.state::<Runtime>();
                let mut s = state.0.lock().unwrap();
                s.compact = !s.compact;
            }
            resize(&app, &win)?;
        }
        "guide" | "controls" => {
            {
                let state = app.state::<Runtime>();
                let mut s = state.0.lock().unwrap();
                s.guide = action == "guide";
                s.compact = false;
            }
            resize(&app, &win)?;
        }
        "click-through" => {
            let enabled = {
                let state = app.state::<Runtime>();
                let mut s = state.0.lock().unwrap();
                s.click_through = !s.click_through;
                s.click_through
            };
            win.set_ignore_cursor_events(enabled)
                .map_err(|e| e.to_string())?;
        }
        "opacity" => {
            let opacity = value
                .filter(|v| v.is_finite() && (0.55..=1.0).contains(v))
                .ok_or("Opacity must be 0.55–1.0")?;
            app.state::<Runtime>().0.lock().unwrap().opacity = opacity;
        }
        "preview" => {
            let state = app.state::<Runtime>();
            let mut s = state.0.lock().unwrap();
            s.desktop_preview = !s.desktop_preview;
            s.hidden_by_user = false;
        }
        _ => return Err("Unknown native action".into()),
    }
    app.state::<Runtime>().0.lock().unwrap().visible = win.is_visible().unwrap_or(false);
    save(&app);
    publish(&app);
    Ok(())
}

fn resize(app: &tauri::AppHandle, win: &tauri::WebviewWindow) -> Result<(), String> {
    let s = app.state::<Runtime>().0.lock().unwrap().clone();
    let (width, height) = interaction::size(s.guide, s.compact);
    interaction::configure(win, s.guide, window::game_window().is_some())?;
    win.set_size(tauri::LogicalSize::new(width, height))
        .map_err(|e| e.to_string())
}

fn main() {
    let toggle: Shortcut = "Ctrl+Shift+Space".parse().unwrap();
    let passthrough: Shortcut = "Ctrl+Shift+X".parse().unwrap();
    tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        let action = if *shortcut == toggle {
                            "toggle"
                        } else if *shortcut == passthrough {
                            "click-through"
                        } else {
                            return;
                        };
                        let _ = native_action(app.clone(), action.into(), None);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            bridge::api,
            file_picker::select_index,
            interaction::drag_overlay,
            native_state,
            native_action
        ])
        .setup(|app| {
            let mut saved: ViewState = std::fs::read(state_file())
                .ok()
                .and_then(|x| serde_json::from_slice(&x).ok())
                .unwrap_or_default();
            // Every launch has an escape route, regardless of the previous pass-through state.
            saved.click_through = false;
            saved.hidden_by_user = false;
            saved.game_detected = window::game_window().is_some();
            saved.guide = true;
            saved.compact = false;
            saved.hotkey_errors.clear();
            saved.closing = false;
            saved.shutdown_error = None;
            app.manage(Runtime(Mutex::new(saved)));
            let config = app.config().app.windows[0].clone();
            let win = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?.build()?;
            interaction::install(&win).map_err(std::io::Error::other)?;
            resize(app.handle(), &win).map_err(std::io::Error::other)?;
            win.center()?;
            win.show()?;
            for text in ["Ctrl+Shift+Space", "Ctrl+Shift+X"] {
                if let Err(error) = app.global_shortcut().register(text) {
                    app.state::<Runtime>()
                        .0
                        .lock()
                        .unwrap()
                        .hotkey_errors
                        .push(format!("{text}: {error}"));
                }
            }
            use tauri::menu::{Menu, MenuItem};
            let show = MenuItem::with_id(
                app,
                "toggle",
                "Show / hide · Ctrl+Shift+Space",
                true,
                None::<&str>,
            )?;
            let click = MenuItem::with_id(
                app,
                "click-through",
                "Toggle mouse pass-through",
                true,
                None::<&str>,
            )?;
            let preview =
                MenuItem::with_id(app, "preview", "Toggle desktop preview", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Exile Lens", true, None::<&str>)?;
            let mut pixels = vec![0u8; 32 * 32 * 4];
            for y in 0..32i32 {
                for x in 0..32i32 {
                    if (x - 16).abs() + (y - 16).abs() < 13 {
                        let i = ((y * 32 + x) * 4) as usize;
                        pixels[i..i + 4].copy_from_slice(&[216, 190, 132, 255]);
                    }
                }
            }
            tauri::tray::TrayIconBuilder::new()
                .icon(tauri::image::Image::new_owned(pixels, 32, 32))
                .tooltip("Exile Lens · Ctrl+Shift+Space")
                .menu(&Menu::with_items(app, &[&show, &click, &preview, &quit])?)
                .on_menu_event(|app, event| {
                    let _ = native_action(app.clone(), event.id.as_ref().into(), None);
                })
                .build(app)?;
            window::start(app.handle().clone(), win);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                shutdown::begin(window.app_handle().clone());
            }
        })
        .run(tauri::generate_context!())
        .expect("Failed to run Exile Lens overlay");
}
