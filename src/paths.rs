use std::path::{Path, PathBuf};

fn find_root(executable: &Path) -> Option<PathBuf> {
    executable.parent()?.ancestors().find_map(|dir| {
        (dir.join("app/cli.mjs").is_file() && dir.join("package.json").is_file())
            .then(|| dir.to_path_buf())
    })
}

pub fn root() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let root =
        find_root(&exe).ok_or("Keep the core executable inside the extracted Exile Lens folder")?;
    std::fs::canonicalize(root).map_err(|e| e.to_string())
}
