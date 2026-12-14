use std::path::{Path, PathBuf};
use std::sync::OnceLock;

fn find_root(executable: &Path) -> Option<PathBuf> {
    executable.parent()?.ancestors().find_map(|dir| {
        (dir.join("app/cli.mjs").is_file() && dir.join("package.json").is_file())
            .then(|| dir.to_path_buf())
    })
}

pub fn root() -> &'static Path {
    static ROOT: OnceLock<PathBuf> = OnceLock::new();
    ROOT.get_or_init(|| {
        std::env::current_exe()
            .ok()
            .and_then(|exe| find_root(&exe))
            .expect("Keep the overlay executable inside the extracted Exile Lens folder")
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn finds_runtime_root_from_a_relocated_executable_not_the_build_machine() {
        let base = std::fs::canonicalize(std::env::temp_dir()).unwrap();
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = base.join(format!("exile-lens-path-test-{stamp}"));
        std::fs::create_dir(&dir).unwrap();
        std::fs::create_dir(dir.join("app")).unwrap();
        std::fs::write(dir.join("app/cli.mjs"), "").unwrap();
        std::fs::write(dir.join("package.json"), "{}").unwrap();
        assert_eq!(find_root(&dir.join("bin/overlay.exe")), Some(dir.clone()));
        assert_eq!(
            find_root(&dir.join("native/target/debug/overlay.exe")),
            Some(dir.clone())
        );
        // Only remove this test's exclusively created, verified scratch directory.
        let resolved = std::fs::canonicalize(&dir).unwrap();
        assert!(resolved.starts_with(&base));
        assert_eq!(resolved, dir);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
