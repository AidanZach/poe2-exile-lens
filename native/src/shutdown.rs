use serde_json::{json, Value};
use std::net::{SocketAddr, TcpStream};
use std::path::Path;
use std::time::{Duration, Instant};
use tauri::Manager;

fn owned(health: &Value, root: &Path) -> bool {
    if health["name"] != "exile-lens" {
        return false;
    }
    let Some(service) = health["root"]
        .as_str()
        .and_then(|p| std::fs::canonicalize(p).ok())
    else {
        return false;
    };
    let Ok(expected) = std::fs::canonicalize(root) else {
        return false;
    };
    service.to_string_lossy().to_lowercase() == expected.to_string_lossy().to_lowercase()
}

fn drain(
    root: &Path,
    mut request: impl FnMut(&str, Option<&Value>, Option<&str>) -> Result<Option<Value>, String>,
    mut wait: impl FnMut() -> Result<(), String>,
) -> Result<(), String> {
    let Some(health) = request("/api/health", None, None)? else {
        return Ok(());
    };
    // Never shut down a service belonging to another extracted installation.
    if !owned(&health, root) {
        return Ok(());
    }
    let Some(session) = request("/api/session", None, None)? else {
        return Ok(());
    };
    let token = session["token"]
        .as_str()
        .filter(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        .ok_or("Invalid shutdown session token")?;
    let Some(reply) = request("/api/shutdown", Some(&json!({})), Some(token))? else {
        return Ok(());
    };
    if reply["status"] != "shutting_down" {
        return Err("The service did not acknowledge shutdown".into());
    }
    loop {
        wait()?;
        match request("/api/health", None, None)? {
            None => return Ok(()),
            Some(value) if !owned(&value, root) => return Ok(()),
            Some(_) => {}
        }
    }
}

fn stop_service(root: &Path) -> Result<(), String> {
    let addr = SocketAddr::from(([127, 0, 0, 1], 4782));
    let started = Instant::now();
    drain(
        root,
        |route, body, token| match crate::bridge::request_at(addr, route, body, token) {
            Ok(value) => Ok(Some(value)),
            Err(_) if service_absent(addr) => Ok(None),
            Err(error) => Err(error),
        },
        || {
            if started.elapsed() > Duration::from_secs(1800) {
                return Err("Still waiting for the local service. Check the active patch operation, then click X again.".into());
            }
            std::thread::sleep(Duration::from_millis(250));
            Ok(())
        },
    )
}

fn service_absent(addr: SocketAddr) -> bool {
    // Windows can take slightly over two seconds to report a refused loopback
    // connection. A two-second deadline hides that evidence as TimedOut.
    // Only a definite refusal means shutdown finished; timeouts still fail.
    matches!(
        TcpStream::connect_timeout(&addr, Duration::from_secs(5)),
        Err(e) if e.kind() == std::io::ErrorKind::ConnectionRefused
    )
}

pub fn begin(app: tauri::AppHandle) {
    {
        let state = app.state::<crate::Runtime>();
        let mut state = state.0.lock().unwrap();
        if state.closing {
            return;
        }
        state.closing = true;
        state.shutdown_error = None;
    }
    crate::publish(&app);
    std::thread::spawn(move || match stop_service(crate::paths::root()) {
        Ok(()) => {
            crate::save(&app);
            app.exit(0);
        }
        Err(error) => {
            {
                let state = app.state::<crate::Runtime>();
                let mut state = state.0.lock().unwrap();
                state.closing = false;
                state.shutdown_error = Some(format!(
                    "Could not finish closing: {error}. Click X to retry."
                ));
                state.hidden_by_user = false;
                state.desktop_preview = true;
            }
            if let Some(win) = app.get_webview_window("overlay") {
                let _ = win.show();
            }
            crate::publish(&app);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn distinguishes_a_live_listener_from_a_closed_windows_port() {
        let listener = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let addr = listener.local_addr().unwrap();
        assert!(!service_absent(addr));
        drop(listener);
        assert!(service_absent(addr));
    }
    #[test]
    fn close_waits_for_service_to_finish_and_authenticates_shutdown() {
        let root = std::env::temp_dir();
        let health = json!({"name":"exile-lens","root":root});
        let mut calls = 0;
        let mut waits = 0;
        drain(
            &root,
            |route, body, token| {
                calls += 1;
                Ok(match calls {
                    1 => {
                        assert_eq!(route, "/api/health");
                        Some(health.clone())
                    }
                    2 => {
                        assert_eq!(route, "/api/session");
                        Some(json!({"token":"a".repeat(64)}))
                    }
                    3 => {
                        assert_eq!(route, "/api/shutdown");
                        assert!(body.is_some());
                        assert_eq!(token, Some("a".repeat(64).as_str()));
                        Some(json!({"status":"shutting_down"}))
                    }
                    4 | 5 => {
                        assert_eq!(route, "/api/health");
                        Some(health.clone())
                    }
                    6 => None,
                    _ => panic!("Unexpected shutdown request"),
                })
            },
            || {
                waits += 1;
                Ok(())
            },
        )
        .unwrap();
        assert_eq!(calls, 6);
        assert_eq!(waits, 3);
    }
    #[test]
    fn close_handles_an_absent_service_and_leaves_other_installations_alone() {
        let root = std::env::temp_dir();
        drain(
            &root,
            |_, _, _| Ok(None),
            || panic!("Absent service must not wait"),
        )
        .unwrap();
        let mut calls = 0;
        drain(
            &root,
            |_, _, _| {
                calls += 1;
                Ok(Some(
                    json!({"name":"exile-lens","root":root.join("not-this-installation")}),
                ))
            },
            || panic!("Foreign service must not wait"),
        )
        .unwrap();
        assert_eq!(calls, 1);
    }
    #[test]
    fn failed_shutdown_is_reported_instead_of_claiming_the_service_exited() {
        let root = std::env::temp_dir();
        assert_eq!(
            drain(
                &root,
                |_, _, _| Err("Local service timed out".into()),
                || Ok(())
            )
            .unwrap_err(),
            "Local service timed out"
        );
    }
}
