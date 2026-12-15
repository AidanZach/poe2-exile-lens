use std::{os::windows::ffi::OsStrExt, path::PathBuf};
use windows::{
    core::{PCWSTR, PWSTR},
    Win32::UI::Controls::Dialogs::{
        CommDlgExtendedError, GetOpenFileNameW, OFN_EXPLORER, OFN_FILEMUSTEXIST, OFN_NOCHANGEDIR,
        OFN_PATHMUSTEXIST, OPENFILENAMEW,
    },
};

fn initial_directory(initial: Option<&str>) -> Option<PathBuf> {
    let value = initial.filter(|s| s.len() < 4096 && !s.contains('\0'))?;
    let path = PathBuf::from(value.trim().replace('/', "\\"));
    if !path.is_absolute() {
        return None;
    }
    if path.is_dir() {
        return Some(path);
    }
    path.parent().filter(|dir| dir.is_dir()).map(PathBuf::from)
}

#[tauri::command]
pub async fn select_index(initial: Option<String>) -> Result<Option<String>, String> {
    if crate::window::game_window().is_some() {
        return Err(
            "Close POE2 before opening the index picker. Your saved index remains selected.".into(),
        );
    }
    tauri::async_runtime::spawn_blocking(move || {
        let filter: Vec<u16> = "POE2 main bundle index\0_.index.bin\0BIN files\0*.bin\0\0"
            .encode_utf16()
            .collect();
        let title: Vec<u16> = "Select POE2 Bundles2 index\0".encode_utf16().collect();
        let mut buffer = vec![0u16; 32768];
        // Pass a filename and directory separately. Saved profiles can use '/'
        // separators, which the legacy dialog rejects in its filename buffer.
        for (to, from) in buffer.iter_mut().zip("_.index.bin".encode_utf16()) {
            *to = from;
        }
        let directory: Option<Vec<u16>> = initial_directory(initial.as_deref())
            .map(|dir| dir.as_os_str().encode_wide().chain(Some(0)).collect());
        let mut dialog = OPENFILENAMEW {
            lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
            lpstrFilter: PCWSTR(filter.as_ptr()),
            lpstrFile: PWSTR(buffer.as_mut_ptr()),
            nMaxFile: buffer.len() as u32,
            lpstrInitialDir: directory
                .as_ref()
                .map_or(PCWSTR::null(), |dir| PCWSTR(dir.as_ptr())),
            lpstrTitle: PCWSTR(title.as_ptr()),
            Flags: OFN_EXPLORER | OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR,
            ..Default::default()
        };
        // Buffers above remain alive for the modal call; the pointer is not retained by Windows.
        if unsafe { GetOpenFileNameW(&mut dialog) }.as_bool() {
            let n = buffer
                .iter()
                .position(|c| *c == 0)
                .ok_or("Invalid selected path")?;
            let file = String::from_utf16(&buffer[..n]).map_err(|e| e.to_string())?;
            let name = std::path::Path::new(&file)
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("");
            if !name.eq_ignore_ascii_case("_.index.bin") {
                return Err(
                    "Select the main _.index.bin inside Bundles2. Quality indices are unsupported."
                        .into(),
                );
            }
            Ok(Some(file))
        } else {
            let error = unsafe { CommDlgExtendedError() };
            if error.0 == 0 {
                Ok(None)
            } else {
                Err(format!(
                    "Could not open the file picker (Windows error {}). Your saved index remains selected; paste a valid main _.index.bin path or try again.",
                    error.0
                ))
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn forward_slash_profiles_open_the_existing_folder_without_seeding_a_full_filename() {
        let base = std::fs::canonicalize(std::env::temp_dir()).unwrap();
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = base.join(format!("exile-picker space-\u{e9}-{stamp}"));
        std::fs::create_dir(&dir).unwrap();
        let path = dir.join("_.index.bin").to_string_lossy().replace('\\', "/");
        assert_eq!(initial_directory(Some(&path)), Some(dir.clone()));
        assert_eq!(initial_directory(dir.to_str()), Some(dir.clone()));
        assert_eq!(initial_directory(Some("_.index.bin")), None);
        assert_eq!(initial_directory(Some("bad\0path")), None);
        assert_eq!(initial_directory(None), None);
        // The fixture is empty; nonrecursive removal cannot delete user files.
        std::fs::remove_dir(dir).unwrap();
    }
}
