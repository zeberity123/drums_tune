//! Drums Tune: a drum tuner. The page in `web/` is the whole interface and owns the microphone;
//! this shell does the listening (`tuner.rs`: finding the taps and their pitch), knows what a
//! drum should be tuned to (`presets.rs`), and tells a newer release from the copy that runs
//! (`update.rs`).

mod pitch;
mod presets;
mod tuner;
mod update;

use std::sync::Mutex;

use base64::Engine;
use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

struct Shell {
    tuner: Mutex<tuner::Tuner>,
}

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

#[derive(Serialize)]
struct AppInfo {
    version: &'static str,
    mobile: bool,
    /// Where the page asks GitHub for the latest release.
    updates: String,
}

#[tauri::command]
fn app_info() -> AppInfo {
    AppInfo { version: env!("CARGO_PKG_VERSION"), mobile: cfg!(mobile), updates: update::latest_url() }
}

#[tauri::command]
fn note_of(hz: f32) -> Result<pitch::Note, String> {
    if hz.is_finite() && hz > 0.0 { Ok(pitch::note(hz)) } else { Err("Not a pitch.".into()) }
}

/// The drums, shells and tunings there are to choose from.
#[tauri::command]
fn catalog() -> presets::Catalog {
    presets::catalog()
}

/// What each drum of the kit should be tuned to.
#[tauri::command]
fn targets(kit: presets::Kit) -> Result<presets::Plan, String> {
    presets::plan(&kit)
}

/// Sets what the tuner listens for: called when the microphone opens and whenever the drum, the
/// head or the filter changes. `fresh` also makes it forget the signal so far.
#[tauri::command]
fn listen(shell: State<'_, Shell>, settings: tuner::Settings, fresh: bool) {
    let mut tuner = lock(&shell.tuner);
    tuner.configure(settings);
    if fresh { tuner.reset(); }
}

/// The next piece of the microphone signal: 16-bit samples, little-endian, in base64. The page
/// sends one piece at a time and waits for the answer, so they arrive in order.
#[tauri::command(async)]
fn feed(shell: State<'_, Shell>, pcm: String, rate: u32) -> Result<tuner::Heard, String> {
    // A piece is a few hundredths of a second; ten seconds is already a page gone wrong.
    if pcm.len() > 8 << 20 { return Err("Too much sound at once.".into()); }
    let bytes = base64::engine::general_purpose::STANDARD.decode(pcm.as_bytes()).map_err(|_| "The sound could not be read.".to_string())?;
    let samples: Vec<f32> = bytes.chunks_exact(2).map(|pair| i16::from_le_bytes([pair[0], pair[1]]) as f32 / 32768.0).collect();
    Ok(lock(&shell.tuner).feed(&samples, rate))
}

/// Whether `release`, GitHub's answer about the latest one, is newer than this copy; and if so,
/// the file of it this phone wants.
#[tauri::command]
fn find_update(release: update::Release) -> Option<update::Update> {
    update::find(&release, env!("CARGO_PKG_VERSION"), cfg!(mobile), cfg!(target_arch = "aarch64"))
}

/// Hands the update to the browser, which downloads it; Android then offers to install it.
#[tauri::command]
fn open_update(app: AppHandle, url: String) -> Result<(), String> {
    if !update::allowed(&url) { return Err("That is not a release of Drums Tune.".into()); }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(Shell { tuner: Mutex::new(tuner::Tuner::new()) })
        .invoke_handler(tauri::generate_handler![app_info, catalog, targets, note_of, listen, feed, find_update, open_update])
        .run(tauri::generate_context!())
        .expect("error while running Drums Tune");
}
