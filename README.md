# Drums Tune

A drum tuner for Android. Tap the head, read its pitch, and see how far it is from where it should
be: for a maple, a birch or an oak kit. Written in Rust (Tauri 2) with a plain HTML, CSS and JS
interface, the same way as [UT Downloader](https://github.com/zeberity123/ut_downloader).

## What it does

- **Hears a tap** on the drum through the phone's microphone and shows its pitch in Hz, with the
  nearest note. It reads from 30 Hz to about 700 Hz, to a few tenths of a hertz.
- **Lug by lug**: the head is drawn from above. Choose a lug, tap an inch from it, and the lug keeps
  its reading and how far it is from the target. *Spread* is the difference between the highest and
  the lowest lug.
- **Tighten or loosen**: a gauge of 10 Hz to either side of the target. Within 1 Hz is in tune,
  within 4 Hz is near.
- **Three readings per drum**: the batter head, the resonant head (the snare side, on a snare), and
  the drum's note, which is a hit in the centre with both heads free.
- **Targets** for a kit of kick (18 to 24"), snare (12 to 14") and toms (8 to 18"), from three
  choices: the **shell** (maple, birch, oak), the **tuning** (low, medium, high) and the **sustain
  of the toms** (max, long, medium, short). Any target can be moved in steps of 0.5 Hz.
- **Filter**: listens only within 20 % of the target, for the drum that keeps answering with
  another overtone. The other overtones of a tap are listed; pressing one puts the filter on it.
- Dark and light, in English, Korean and Japanese. The screen stays on while the app is open.
  The sound never leaves the phone: it is analysed there and not kept. The one thing the app asks
  the network is whether GitHub has a newer release of it.

## Where the numbers come from

The targets are the starting points Overtone Labs publish for the Tune-Bot:

| What | From |
|---|---|
| Which notes suit which toms, and their intervals (thirds, fourths, a fifth for two toms) | [Tune-Bot Drum-Set Tuning Guide](https://tune-bot.com/tunebottuningguide.pdf), table 1 |
| The note each tom size sits at by itself: 18" B1, 16" D2, 15" E2, 14" F2, 13" G2, 12" A♯2, 10" D3, 8" G3 | the [tuning calculator](https://tune-bot.com/tuning-calculator/) on tune-bot.com |
| The lug pitch of the two tom heads against the drum's note: ×1.72 for both (max), ×1.667 and ×1.775 (long), ×1.5 and ×1.972 (medium), ×1.33 and ×2.224 (short) | the same calculator, batter head lower |
| 14" snare: note from E3 to A♯3, the snare side a fifth above the batter head and never over 400 Hz | the guide's snare table |
| Kick: 24" around C♯1, 22" D♯1, 20" F1, 18" G1; the resonant head a fifth above the batter head | the guide's bass drum table |
| The filter's 20 %; "near" within 4 Hz | the Tune-Bot Studio manual; the Drumtune PRO manual |
| In tune within 1 Hz | this app's choice, between Drumtune PRO's 0.5 Hz and the 2 Hz the Tune-Bot manual allows between lugs |

"Medium" is the table's middle. "Low" and "high" move the toms and the snare two semitones and the
kick one. The guide itself says its notes can be moved a few semitones either way.

**Other tuner apps.** Drumtune PRO (Google Play) and Ultimate Drum Tune (App Store, Google Play)
were looked at first. Neither publishes its tables: their presets exist only inside the paid apps,
and are not taken from there. Neither has a setting for the shell's wood, either. Drumtune PRO
works out lug pitches as a multiple of the drum's note, as the Tune-Bot does; Ultimate Drum Tune
measures each drum.

**The shells.** Nobody publishes tuning numbers for woods. Makers and reviewers describe them in
words ([Modern Drummer](https://www.moderndrummer.com/2015/02/need-know-drum-shells/),
[Yamaha](https://hub.yamaha.com/drums/stage/a-brief-guide-to-drum-tonewoods),
[Thomann](https://www.thomann.co.uk/onlineexpert_page_drum_shells_shell_materials.html)): maple
even and warm with a long sustain, birch with boosted highs and a short, punchy note, oak loud with
a low note that fades quickly. The three woods are within 15 % of one another in hardness and 9 %
in density. So the app does little, and says so: maple uses the published values as they are,
birch is set one semitone higher, oak one semitone lower. That is this app's reading of those
descriptions, not a measurement. Snares of 12 and 13" have no published table and are marked as
carried over from the 14" one.

All of this is where to start. The last word is the ear's.

## How it listens

The page opens the microphone, with the phone's echo, noise and level processing asked off, and
hands the signal to the Rust side in pieces of a twentieth of a second. There (`tuner.rs`):

1. The signal is brought down to about 8 kHz.
2. A tap is a sudden rise: 12 dB over the room and 9 dB over the moment before.
3. The stick's click (12 ms) is skipped. What follows is taken until it has rung out, 0.1 to 0.4 s.
4. Its spectrum (32768 points, a quarter of a hertz apart) is searched for the strongest partial
   in the drum's range; a parabola through the three points at the top places it between them.
5. A tap whose strongest partial does not stand 16 dB above the rest is called unclear and changes
   nothing.

A drum's overtones are not multiples of its note, so nothing is derived: the tuner reports the
partial that sounds, as a clip-on drum tuner does. *Drum note* takes the lowest strong partial
instead of the strongest.

## Install

The [latest release](https://github.com/zeberity123/drums_tune/releases/latest) has
`Drums-Tune-<version>-android-arm64.apk`. Open that page on the phone, download the file and open
it, and allow the installation from the browser when Android asks. It needs Android 8 or newer on
a 64-bit ARM phone. The first press on **Listen** asks for the microphone.

**Updates.** When the app starts, and when it comes back to the front (at most once an hour), it
asks GitHub for the latest release. A newer one shows as a line at the top: **Update** hands the
APK to the browser, which downloads it, and opening the download installs it over the copy that is
there. Settings and the kit are kept. Android only does this when both copies are signed with the
same key.

## Building

Requirements: [Rust](https://rustup.rs) with the Android targets, Node.js, a JDK (17 or newer),
and the Android SDK with an NDK.

```
rustup target add aarch64-linux-android armv7-linux-androideabi
npm install
packaging\build-android.ps1          (or: npm run android)
```

The script finds the JDK and the SDK under `%LOCALAPPDATA%\Android` (`jdk\*` and `Sdk`) when
`JAVA_HOME`, `ANDROID_HOME` and `NDK_HOME` are not set, and leaves the APK in `dist\`.
`-Targets aarch64,armv7` adds 32-bit phones; `-Debug` makes a debug build.

**The signing key.** The first release build makes `%USERPROFILE%\.tauri\drums-tune.jks` and writes
its password to `src-tauri\gen\android\key.properties`, which is not in git. Keep a copy of both:
a phone only installs an update over a copy signed with the same key.

The Android project in `src-tauri/gen/android` is kept in git. What differs from the Tauri
template: the microphone permissions and the portrait lock in `AndroidManifest.xml`; the screen
that stays on and the page kept between the system bars in `MainActivity.kt`; the signing in
`app/build.gradle.kts`; the window colour in `res/values*/`.

## Making a release

```
packaging\release.ps1                         (or: npm run release)
packaging\release.ps1 -Bump minor -Notes "What is new"
```

One command after a change: it raises the version (the patch number unless told otherwise) in
`package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`, runs the tests, builds and
signs the APK, commits everything that changed as `Release v<version>`, tags it, pushes, and
creates the GitHub release with the APK. Phones are offered it the next time the app opens.
Nothing is pushed before the build has succeeded. It needs the
[GitHub CLI](https://cli.github.com), logged in.

The version must go up each time: Android does not install an older version over a newer one.

## The desktop window

The same code runs as a desktop window, which is how it is developed and tested:

```
cd src-tauri
cargo build
cd ..
src-tauri\target\debug\drums-tune.exe
```

## Tests

```
cargo test --lib             in src-tauri: the tuner on made-up taps (pitch, rows of taps, noise,
                             quiet and unclear taps, the filter), the notes, the targets,
                             which release is an update
npm run test:window          the desktop window with a microphone that plays a file of taps:
                             the kit, listening, the lugs, the filter, shells, languages,
                             the offer of a newer release
```

`test:window` drives the WebView2 window through Playwright over the DevTools protocol; the
webview is started with a fake microphone that plays `diagnostics\taps.wav`, which the test
writes. The page, the microphone path and the tuner are the ones the phone runs.

## How it is built

| Part | Where |
|---|---|
| Finding the taps and their pitch | `src-tauri/src/tuner.rs` |
| What a drum should be tuned to | `src-tauri/src/presets.rs` |
| Notes and frequencies | `src-tauri/src/pitch.rs` |
| Which release is an update for this copy | `src-tauri/src/update.rs` |
| The commands the page may call | `src-tauri/src/lib.rs` |
| Interface | `web/` (plain HTML, CSS and JS; set in [Pretendard](https://github.com/orioncactus/pretendard), SIL OFL, `web/fonts/`) |
| The microphone | `web/mic.js`, `web/worklet.js` |
| Android project | `src-tauri/gen/android` |
| Building the APK; publishing a release | `packaging/build-android.ps1`; `packaging/release.ps1` |

## Notes

- Tune-Bot is a trademark of Overtone Labs; this app is not connected to them, nor to the makers
  of Drumtune PRO or Ultimate Drum Tune.
- A phone's microphone is made for voices. Some roll off under 80 Hz, which makes a kick's note
  (30 to 60 Hz) faint; its lug pitches are half as high again and easier to hear.
- The app has been run as a desktop window with made-up taps. On a phone it has been built but not
  yet run: the first real drum is still ahead of it. The same holds for the update: the offer is
  tested in the window, the installation over an older copy is not.
