// All access to the shell lives here. Each method is one command in src-tauri/src/lib.rs.
const T = window.__TAURI__;
const invoke = (command, args) => {
  if (!T) return Promise.reject(new Error('This page runs inside the Drums Tune app.'));
  return T.core.invoke(command, args);
};

/** The text of an error from the shell, which arrives as a plain string. */
export const errorText = error => String(error?.message ?? error ?? '');

export class API {
  info() { return invoke('app_info'); }
  /** The drums, shells and tunings there are to choose from. */
  catalog() { return invoke('catalog'); }
  /** What each drum of `kit` should be tuned to. */
  targets(kit) { return invoke('targets', {kit}); }
  noteOf(hz) { return invoke('note_of', {hz}); }
  /** Sets what the tuner listens for; `fresh` also makes it forget the signal so far. */
  listen(settings, fresh = false) { return invoke('listen', {settings, fresh}); }
  /** Whether GitHub's answer about the latest release is an update for this copy: `{version, url}` or null. */
  findUpdate(release) { return invoke('find_update', {release}); }
  openUpdate(url) { return invoke('open_update', {url}); }
  /** Hands over a piece of the microphone signal and returns what was heard in it. */
  feed(pcm, rate) { return invoke('feed', {pcm, rate}); }
}
