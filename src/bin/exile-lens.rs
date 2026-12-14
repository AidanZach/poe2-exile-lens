#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

#[cfg(target_os = "windows")]
fn main() {
    use std::os::windows::process::CommandExt;
    let result = (|| -> Result<(), String> {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let root = exe
            .parent()
            .and_then(|p| {
                p.ancestors()
                    .find(|p| p.join("Start-Overlay.ps1").is_file())
            })
            .ok_or("Extract the entire ZIP before launching Exile Lens.")?;
        let shell = std::path::PathBuf::from(
            std::env::var_os("SystemRoot").ok_or("Windows directory unavailable")?,
        )
        .join("System32/WindowsPowerShell/v1.0/powershell.exe");
        let logs = root.join("logs");
        std::fs::create_dir_all(&logs).map_err(|e| e.to_string())?;
        let stdout_path = logs.join("launcher.stdout.log");
        let stderr_path = logs.join("launcher.stderr.log");
        let stdout = std::fs::File::create(&stdout_path).map_err(|e| e.to_string())?;
        let stderr = std::fs::File::create(&stderr_path).map_err(|e| e.to_string())?;
        // File redirects prevent background children from keeping capture pipes open.
        let status = std::process::Command::new(shell)
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
            ])
            .arg(root.join("Start-Overlay.ps1"))
            .current_dir(root)
            .creation_flags(0x08000000)
            .stdin(std::process::Stdio::null())
            .stdout(stdout)
            .stderr(stderr)
            .status()
            .map_err(|e| e.to_string())?;
        if !status.success() {
            return Err(format!(
                "{}\nSee {}",
                std::fs::read_to_string(stderr_path).unwrap_or_default(),
                stdout_path.display()
            ));
        }
        Ok(())
    })();
    if let Err(error) = result {
        #[link(name = "user32")]
        extern "system" {
            fn MessageBoxW(window: isize, text: *const u16, title: *const u16, style: u32) -> i32;
        }
        let text: Vec<u16> = format!(
            "Exile Lens could not start.\n\n{error}\n\nSee README.md for setup and recovery."
        )
        .encode_utf16()
        .chain(Some(0))
        .collect();
        let title: Vec<u16> = "Exile Lens".encode_utf16().chain(Some(0)).collect();
        unsafe {
            MessageBoxW(0, text.as_ptr(), title.as_ptr(), 0x10);
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn main() {
    eprintln!("The Exile Lens desktop launcher requires Windows x64.");
}
