use windows::{
    core::{PCWSTR, PWSTR},
    Win32::UI::Controls::Dialogs::{
        CommDlgExtendedError, GetOpenFileNameW, OFN_EXPLORER, OFN_FILEMUSTEXIST, OFN_NOCHANGEDIR,
        OFN_PATHMUSTEXIST, OPENFILENAMEW,
    },
};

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
        if let Some(value) = initial.filter(|s| s.len() < 4096 && !s.contains('\0')) {
            for (to, from) in buffer.iter_mut().zip(value.encode_utf16()) {
                *to = from;
            }
        }
        let mut dialog = OPENFILENAMEW {
            lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
            lpstrFilter: PCWSTR(filter.as_ptr()),
            lpstrFile: PWSTR(buffer.as_mut_ptr()),
            nMaxFile: buffer.len() as u32,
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
                Err(format!("File picker failed: {}", error.0))
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}
