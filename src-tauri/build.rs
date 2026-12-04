// The page may call only these commands (see capabilities/default.json).
const COMMANDS: &[&str] = &["app_info", "catalog", "targets", "note_of", "listen", "feed", "find_update", "open_update"];

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run tauri-build");
}
