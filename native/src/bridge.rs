use serde_json::Value;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::time::Duration;

const GETS: &[&str] = &[
    "/api/health",
    "/api/status",
    "/api/campaign",
    "/api/config",
    "/api/host",
    "/api/patches",
    "/api/research",
    "/api/asset-analysis",
    "/api/patch-job",
    "/api/patch-stages",
    "/api/patch-presets",
    "/api/capture",
];
const POSTS: &[&str] = &[
    "/api/task",
    "/api/profile",
    "/api/run",
    "/api/encounter",
    "/api/item",
    "/api/vendor-regex",
    "/api/benchmark",
    "/api/layout",
    "/api/patch-profile",
    "/api/patch-plan",
    "/api/patch-stage",
    "/api/patch-apply",
    "/api/patch-restore",
    "/api/patch-switch",
    "/api/patch-verify",
    "/api/patch-recheck",
    "/api/capture",
    "/api/patch-presets",
    "/api/asset-analysis",
];

fn request(route: &str, body: Option<&Value>, token: Option<&str>) -> Result<Value, String> {
    let addr: SocketAddr = "127.0.0.1:4782".parse().unwrap();
    request_at(addr, route, body, token)
}

pub(crate) fn request_at(
    addr: SocketAddr,
    route: &str,
    body: Option<&Value>,
    token: Option<&str>,
) -> Result<Value, String> {
    let mut socket = TcpStream::connect_timeout(&addr, Duration::from_secs(2))
        .map_err(|_| "Local service is not running. Start Exile Lens first.".to_string())?;
    socket
        .set_read_timeout(Some(Duration::from_secs(10)))
        .map_err(|e| e.to_string())?;
    socket
        .set_write_timeout(Some(Duration::from_secs(5)))
        .map_err(|e| e.to_string())?;
    let payload = body.map(Value::to_string).unwrap_or_default();
    if payload.len() > 2 * 1024 * 1024 {
        return Err("Request exceeds 2 MiB".into());
    }
    let verb = if body.is_some() { "POST" } else { "GET" };
    let auth = token
        .map(|t| format!("X-Exile-Token: {t}\r\n"))
        .unwrap_or_default();
    let header=format!("{verb} {route} HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{auth}\r\n",payload.len());
    socket
        .write_all(header.as_bytes())
        .and_then(|_| socket.write_all(payload.as_bytes()))
        .map_err(|e| e.to_string())?;
    let mut response = Vec::new();
    socket
        .take(4 * 1024 * 1024 + 1)
        .read_to_end(&mut response)
        .map_err(|e| e.to_string())?;
    if response.len() > 4 * 1024 * 1024 {
        return Err("Response exceeds 4 MiB".into());
    }
    let boundary = response
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .ok_or("Invalid service response")?;
    let headers = std::str::from_utf8(&response[..boundary]).map_err(|e| e.to_string())?;
    let status = headers
        .lines()
        .next()
        .and_then(|s| s.split_whitespace().nth(1))
        .and_then(|s| s.parse::<u16>().ok())
        .ok_or("Invalid status")?;
    let value: Value = serde_json::from_slice(&response[boundary + 4..])
        .map_err(|e| format!("Invalid service JSON: {e}"))?;
    if status >= 400 {
        return Err(value["error"]
            .as_str()
            .unwrap_or("Service rejected request")
            .to_string());
    }
    Ok(value)
}

pub fn call(route: String, body: Option<Value>) -> Result<Value, String> {
    let allowed = if body.is_some() { POSTS } else { GETS };
    if !allowed.contains(&route.as_str()) {
        return Err("Route is not allowed by the native bridge".into());
    }
    if body.is_some() {
        let session = request("/api/session", None, None)?;
        let token = session["token"]
            .as_str()
            .ok_or("Service did not provide session token")?;
        request(&route, body.as_ref(), Some(token))
    } else {
        request(&route, None, None)
    }
}

#[tauri::command]
pub async fn api(route: String, body: Option<Value>) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || call(route, body))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn rejects_unlisted_and_header_injection_routes() {
        assert!(call("/api/session".into(), None).is_err());
        assert!(call("/api/status\r\nInjected: yes".into(), None).is_err());
        assert!(call("/api/status".into(), Some(json!({}))).is_err());
    }
}
