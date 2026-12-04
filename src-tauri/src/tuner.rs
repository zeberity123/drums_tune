//! Hears drum taps in the microphone signal and measures their pitch.
//!
//! The page hands over the microphone samples as they arrive (`Tuner::feed`). They are brought down
//! to about 8 kHz, which is plenty for drums: the pitches a drum is tuned by lie between 30 Hz and
//! 1 kHz. A tap is a sudden rise of the level over the room's noise. What follows the stick's
//! click is cut out, until it has rung out or 0.4 s have passed, and its spectrum is searched for
//! the strongest partial. That is the pitch shown, the same thing a clip-on drum tuner reads.
//!
//! A drum is not a string: its partials are not multiples of one another, so there is no
//! "fundamental" to derive from them. Which partial is the strongest depends on where the head is
//! struck: in the centre it is the lowest one, the drum's note; an inch from a lug with the other
//! head muted it is the lug pitch. `Settings::focus_hz` narrows the search to the neighbourhood of
//! one pitch, for the drum that keeps answering with another partial.

use std::sync::Arc;

use rustfft::num_complex::Complex32;
use rustfft::{Fft, FftPlanner};
use serde::{Deserialize, Serialize};

use crate::pitch::{self, Note};

/// The rate the analysis works at, give or take: the microphone's rate divided by a whole number.
const WORK_RATE: f32 = 8000.0;
/// At 8 kHz one bin is a quarter of a hertz; the peak is then placed between bins.
const FFT_SIZE: usize = 32768;
/// The level is watched in steps of this length.
const FRAME_SECONDS: f32 = 0.004;
/// The stick's click, left out of the analysis.
const SKIP_SECONDS: f32 = 0.012;
const MIN_WINDOW_SECONDS: f32 = 0.10;
const MAX_WINDOW_SECONDS: f32 = 0.40;
/// A tap has rung out when it is this far (in energy, so 35 dB) under its loudest moment.
const RUNG_OUT: f32 = 3.16e-4;
/// A tap stands this far above the room (12 dB) and above the moment before it (9 dB).
const OVER_FLOOR: f32 = 16.0;
const OVER_BEFORE: f32 = 8.0;
/// After a tap has been read, nothing is taken for this long: the drum is still sounding.
const REST_SECONDS: f32 = 0.08;
/// A partial counts as clear when it stands this far (16 dB) above the middle of the spectrum.
const CLEAR: f32 = 6.3;
/// With a focus, the search covers this much to either side of it: 20 % up and as far down, about
/// three semitones, as the Tune-Bot's filter does. The lug pitch and the drum's note lie further
/// apart than that.
pub const FOCUS_SPAN: f32 = 1.2;
/// Other partials are reported down to this share (-14 dB) of the strongest.
const SIDE_PARTIALS: f32 = 0.2;

#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// The range in which a pitch is looked for.
    pub min_hz: f32,
    pub max_hz: f32,
    /// Look only near this pitch.
    pub focus_hz: Option<f32>,
    /// Take the lowest strong partial instead of the strongest one: the drum's note, when the
    /// first overtone rings about as loud.
    pub lowest: bool,
    /// How loud a tap has to be, in dB below full scale.
    pub threshold_db: f32,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { min_hz: 30.0, max_hz: 1000.0, focus_hz: None, lowest: false, threshold_db: -45.0 }
    }
}

impl Settings {
    /// The settings with every value inside what the analysis can do.
    fn checked(mut self) -> Self {
        let sane = |value: f32, fallback: f32| if value.is_finite() { value } else { fallback };
        self.min_hz = sane(self.min_hz, 30.0).clamp(20.0, 2000.0);
        self.max_hz = sane(self.max_hz, 1000.0).clamp(self.min_hz + 10.0, 3000.0);
        self.focus_hz = self.focus_hz.filter(|hz| hz.is_finite() && *hz > 0.0);
        self.threshold_db = sane(self.threshold_db, -45.0).clamp(-80.0, -6.0);
        self
    }
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Partial {
    pub hz: f32,
    pub note: Note,
    /// Its level against the strongest partial, 0 dB or below.
    pub db: f32,
}

/// One tap, read.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Hit {
    pub hz: f32,
    pub note: Note,
    /// How far the pitch stands out of the rest of the spectrum.
    pub clarity_db: f32,
    /// The loudest moment of the tap, in dB below full scale.
    pub level_db: f32,
    /// The partials in the searched range, strongest first; the first is `hz` unless `lowest` chose another.
    pub partials: Vec<Partial>,
}

/// What `feed` heard in one piece of the signal.
#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Heard {
    /// The loudest sample of the piece, in dB below full scale.
    pub level_db: f32,
    pub hit: Option<Hit>,
    /// A tap was heard, but no pitch stood out of it.
    pub unclear: bool,
}

enum State {
    Waiting,
    /// A tap began at `start` (the click already skipped); `peak` is its loudest frame so far.
    Ringing { start: u64, peak: f32 },
}

pub struct Tuner {
    settings: Settings,
    rate: u32,
    factor: usize,
    work_rate: f32,
    /// The low-pass in front of the decimation, and the samples it still needs from the last piece.
    taps: Vec<f32>,
    carry: Vec<f32>,
    /// The signal at the work rate; `origin` is the position of `samples[0]` in the whole stream.
    samples: Vec<f32>,
    origin: u64,
    frame: usize,
    frame_sum: f32,
    frame_fill: usize,
    /// The energy of the last frames, newest last, and the room's level.
    recent: [f32; 4],
    floor: f32,
    state: State,
    rest_until: u64,
    fft: Arc<dyn Fft<f32>>,
    spectrum: Vec<Complex32>,
    scratch: Vec<Complex32>,
}

impl Tuner {
    pub fn new() -> Self {
        let fft = FftPlanner::<f32>::new().plan_fft_forward(FFT_SIZE);
        let scratch = vec![Complex32::default(); fft.get_inplace_scratch_len()];
        let mut tuner = Tuner {
            settings: Settings::default(), rate: 0, factor: 1, work_rate: WORK_RATE, taps: Vec::new(), carry: Vec::new(),
            samples: Vec::new(), origin: 0, frame: 32, frame_sum: 0.0, frame_fill: 0, recent: [0.0; 4], floor: 0.0,
            state: State::Waiting, rest_until: 0, fft, spectrum: vec![Complex32::default(); FFT_SIZE], scratch,
        };
        tuner.set_rate(48000);
        tuner
    }

    pub fn configure(&mut self, settings: Settings) {
        self.settings = settings.checked();
    }

    /// Forgets what was heard so far; the next piece starts a new stream.
    pub fn reset(&mut self) {
        let rate = self.rate;
        self.rate = 0;
        self.set_rate(rate);
    }

    fn set_rate(&mut self, rate: u32) {
        if rate == self.rate { return; }
        self.rate = rate;
        self.factor = ((rate as f32 / WORK_RATE).round() as usize).max(1);
        self.work_rate = rate as f32 / self.factor as f32;
        self.taps = low_pass(self.factor);
        self.carry.clear();
        self.samples.clear();
        self.origin = 0;
        self.frame = ((self.work_rate * FRAME_SECONDS).round() as usize).max(8);
        self.frame_sum = 0.0;
        self.frame_fill = 0;
        self.recent = [0.0; 4];
        self.floor = 0.0;
        self.state = State::Waiting;
        // The first tenth of a second only sets the room's level: a stream may begin in the middle of a sound.
        self.rest_until = self.seconds(0.1);
    }

    fn seconds(&self, seconds: f32) -> u64 {
        (seconds * self.work_rate).round() as u64
    }

    /// Takes the next piece of the microphone signal, samples between -1 and 1 at `rate` per second.
    pub fn feed(&mut self, input: &[f32], rate: u32) -> Heard {
        let mut heard = Heard { level_db: -120.0, ..Heard::default() };
        if !(8000..=384_000).contains(&rate) { return heard; }
        self.set_rate(rate);
        let peak = input.iter().fold(0.0f32, |peak, sample| if sample.is_finite() { peak.max(sample.abs()) } else { peak });
        heard.level_db = decibels(peak);

        // Down to the work rate: low-pass, then every `factor`-th sample.
        self.carry.extend(input.iter().map(|sample| if sample.is_finite() { *sample } else { 0.0 }));
        let width = self.taps.len();
        let mut at = 0;
        while at + width <= self.carry.len() {
            let sample = self.carry[at..at + width].iter().zip(&self.taps).map(|(x, tap)| x * tap).sum::<f32>();
            at += self.factor;
            self.samples.push(sample);
            self.frame_sum += sample * sample;
            self.frame_fill += 1;
            if self.frame_fill == self.frame {
                let energy = self.frame_sum / self.frame as f32;
                self.frame_sum = 0.0;
                self.frame_fill = 0;
                if let Some(result) = self.frame_done(energy) {
                    match result {
                        Some(hit) => { heard.hit = Some(hit); heard.unclear = false; }
                        None => heard.unclear = heard.hit.is_none(),
                    }
                }
            }
        }
        self.carry.drain(..at);

        // Two seconds of the past are enough; a tap being read is never older than half a second.
        let keep = self.seconds(2.0) as usize;
        if self.samples.len() > keep * 2 {
            let drop = self.samples.len() - keep;
            self.samples.drain(..drop);
            self.origin += drop as u64;
        }
        heard
    }

    /// Looks at the frame that just ended. `Some` when a tap has been read: its pitch, or `None`
    /// inside when no pitch stood out.
    fn frame_done(&mut self, energy: f32) -> Option<Option<Hit>> {
        let now = self.origin + self.samples.len() as u64;
        let mut result = None;
        match self.state {
            State::Waiting => {
                let threshold = 10f32.powf(self.settings.threshold_db / 10.0);
                // The frame right before may hold the beginning of the tap; compare with the ones before it.
                let before = (self.recent[0] + self.recent[1] + self.recent[2]) / 3.0;
                if now >= self.rest_until && energy > threshold && energy > self.floor * OVER_FLOOR && energy > before * OVER_BEFORE {
                    let onset = now - self.frame as u64;
                    self.state = State::Ringing { start: onset + self.seconds(SKIP_SECONDS), peak: energy };
                } else if energy < self.floor || self.floor == 0.0 {
                    self.floor = if self.floor == 0.0 { energy } else { 0.9 * self.floor + 0.1 * energy };
                } else {
                    // The room getting louder is followed slowly: twice as loud after a second and a half.
                    self.floor *= 1.002;
                }
            }
            State::Ringing { start, peak } => {
                let peak = peak.max(energy);
                self.state = State::Ringing { start, peak };
                let length = now.saturating_sub(start);
                let rung_out = energy < (peak * RUNG_OUT).max(self.floor * 2.0);
                if length >= self.seconds(MAX_WINDOW_SECONDS) || (rung_out && length >= self.seconds(MIN_WINDOW_SECONDS)) {
                    let from = (start - self.origin) as usize;
                    let to = (now - self.origin) as usize;
                    result = Some(self.read(from, to, peak));
                    self.state = State::Waiting;
                    self.rest_until = now + self.seconds(REST_SECONDS);
                }
            }
        }
        self.recent = [self.recent[1], self.recent[2], self.recent[3], energy];
        result
    }

    /// The pitch of `samples[from..to]`, when one stands out.
    fn read(&mut self, from: usize, to: usize, peak_energy: f32) -> Option<Hit> {
        let piece = &self.samples[from..to.min(self.samples.len())];
        let length = piece.len().min(FFT_SIZE);
        if length < 64 { return None; }
        let mean = piece[..length].iter().sum::<f32>() / length as f32;
        // The window rises over the first tenth and falls over the rest, as the drum itself does.
        let rise = (length / 10).max(8);
        for (i, slot) in self.spectrum.iter_mut().enumerate() {
            *slot = if i < length {
                let weight = if i < rise {
                    (std::f32::consts::FRAC_PI_2 * i as f32 / rise as f32).sin().powi(2)
                } else {
                    (std::f32::consts::FRAC_PI_2 * (i - rise) as f32 / (length - rise) as f32).cos().powi(2)
                };
                Complex32::new((piece[i] - mean) * weight, 0.0)
            } else {
                Complex32::default()
            };
        }
        self.fft.process_with_scratch(&mut self.spectrum, &mut self.scratch);

        let bin = self.work_rate / FFT_SIZE as f32;
        let nyquist = self.work_rate * 0.45;
        let settings = self.settings;
        let (band_low, band_high) = (settings.min_hz, settings.max_hz.min(nyquist));
        let (mut low, mut high) = (band_low, band_high);
        if let Some(focus) = settings.focus_hz {
            low = low.max(focus / FOCUS_SPAN);
            high = high.min(focus * FOCUS_SPAN);
            if low >= high { (low, high) = (band_low, band_high); }
        }
        let index = |hz: f32| ((hz / bin).round() as usize).clamp(2, FFT_SIZE / 2 - 2);
        let level = |i: usize| self.spectrum[i].norm();

        // What "nothing in particular" looks like here: the middle value of the whole range.
        let mut all: Vec<f32> = (index(band_low)..=index(band_high)).map(level).collect();
        if all.is_empty() { return None; }
        let middle = all.len() / 2;
        let (_, median, _) = all.select_nth_unstable_by(middle, |a, b| a.total_cmp(b));
        let median = median.max(1e-12);

        let (first, last) = (index(low), index(high));
        let mut peaks: Vec<(usize, f32)> = Vec::new();
        for i in first..=last {
            let here = level(i);
            if here > level(i - 1) && here >= level(i + 1) { peaks.push((i, here)); }
        }
        peaks.sort_by(|a, b| b.1.total_cmp(&a.1));
        let top = peaks.first()?.1;
        if top < median * CLEAR { return None; }

        // The partials: each peak that is not the skirt of a stronger one.
        let mut partials: Vec<Partial> = Vec::new();
        for &(i, here) in &peaks {
            if here < top * SIDE_PARTIALS || partials.len() == 5 { break; }
            // Between the three bins around the top, a parabola through their logarithms finds the peak.
            let (a, b, c) = (level(i - 1).max(1e-20).ln(), here.max(1e-20).ln(), level(i + 1).max(1e-20).ln());
            let shift = if (a - 2.0 * b + c).abs() > 1e-12 { (0.5 * (a - c) / (a - 2.0 * b + c)).clamp(-0.5, 0.5) } else { 0.0 };
            let hz = (i as f32 + shift) * bin;
            if partials.iter().any(|other| (hz / other.hz).max(other.hz / hz) < 1.06) { continue; }
            partials.push(Partial { hz, note: pitch::note(hz), db: 20.0 * (here / top).log10() });
        }
        let chosen = if settings.lowest {
            partials.iter().filter(|partial| partial.db >= -6.0).min_by(|a, b| a.hz.total_cmp(&b.hz))?
        } else {
            partials.first()?
        };
        Some(Hit {
            hz: chosen.hz,
            note: chosen.note.clone(),
            clarity_db: 20.0 * (top / median).log10(),
            level_db: 10.0 * peak_energy.max(1e-12).log10(),
            partials,
        })
    }
}

fn decibels(amplitude: f32) -> f32 {
    (20.0 * amplitude.max(1e-6).log10()).max(-120.0)
}

/// A low-pass for taking every `factor`-th sample: a windowed sinc with its edge at half the new
/// Nyquist rate. It leaves everything under 1.3 kHz alone and keeps what would fold back there
/// 70 dB down.
fn low_pass(factor: usize) -> Vec<f32> {
    if factor <= 1 { return vec![1.0]; }
    let width = 8 * factor + 1;
    let centre = (width - 1) as f32 / 2.0;
    let cutoff = 0.5 / factor as f32;   // in cycles per sample, of the input
    let mut taps: Vec<f32> = (0..width).map(|i| {
        let x = i as f32 - centre;
        let sinc = if x == 0.0 { cutoff } else { (std::f32::consts::PI * cutoff * x).sin() / (std::f32::consts::PI * x) };
        let phase = 2.0 * std::f32::consts::PI * i as f32 / (width - 1) as f32;
        sinc * (0.42 - 0.5 * phase.cos() + 0.08 * (2.0 * phase).cos())
    }).collect();
    let sum: f32 = taps.iter().sum();
    for tap in &mut taps { *tap /= sum; }
    taps
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A noise source that gives the same numbers every time.
    struct Noise(u32);
    impl Noise {
        fn next(&mut self) -> f32 {
            self.0 = self.0.wrapping_mul(1664525).wrapping_add(1013904223);
            (self.0 >> 8) as f32 / 8_388_608.0 - 1.0
        }
    }

    /// A drum tap: a short click, then partials (hz, level, seconds to fall to 1/e) ringing out.
    fn tap(rate: u32, partials: &[(f32, f32, f32)], seconds: f32) -> Vec<f32> {
        let mut noise = Noise(7);
        (0..(seconds * rate as f32) as usize).map(|i| {
            let t = i as f32 / rate as f32;
            let click = if t < 0.004 { noise.next() * 0.5 * (1.0 - t / 0.004) } else { 0.0 };
            // The pitch of a struck head starts a little sharp and settles within a few milliseconds.
            let ring: f32 = partials.iter().map(|&(hz, level, decay)| {
                let phase = 2.0 * std::f32::consts::PI * hz * (t - 0.02 * 0.003 * (-t / 0.003).exp());
                level * (-t / decay).exp() * phase.sin()
            }).sum();
            click + ring
        }).collect()
    }

    fn room(rate: u32, seconds: f32, level: f32, seed: u32) -> Vec<f32> {
        let mut noise = Noise(seed);
        (0..(seconds * rate as f32) as usize).map(|_| noise.next() * level).collect()
    }

    fn mix(into: &mut [f32], at: usize, sound: &[f32]) {
        for (slot, sample) in into[at..].iter_mut().zip(sound) { *slot += sample; }
    }

    /// Feeds `signal` in pieces the size the page sends and returns what was heard.
    fn listen(tuner: &mut Tuner, signal: &[f32], rate: u32) -> (Vec<Hit>, usize) {
        let (mut hits, mut unclear) = (Vec::new(), 0);
        for piece in signal.chunks(2048) {
            let heard = tuner.feed(piece, rate);
            if heard.unclear { unclear += 1; }
            hits.extend(heard.hit);
        }
        (hits, unclear)
    }

    #[test]
    fn reads_a_lug_tap() {
        for rate in [48000, 44100, 16000, 96000] {
            for pitch in [61.7, 98.0, 147.3, 233.1, 329.6, 415.0] {
                let mut signal = room(rate, 1.5, 0.002, 3);
                mix(&mut signal, rate as usize / 2, &tap(rate, &[(pitch, 0.5, 0.12), (pitch * 1.59, 0.15, 0.06), (pitch * 2.14, 0.1, 0.04)], 0.8));
                let (hits, _) = listen(&mut Tuner::new(), &signal, rate);
                assert_eq!(hits.len(), 1, "{pitch} Hz at {rate}: {hits:?}");
                assert!((hits[0].hz - pitch).abs() < 0.4, "{pitch} Hz at {rate} read as {}", hits[0].hz);
                assert!(hits[0].clarity_db > 20.0);
            }
        }
    }

    #[test]
    fn reads_a_short_muted_tap() {
        // A snare head with the other head on a towel: gone in a few hundredths of a second.
        let mut signal = room(48000, 1.2, 0.002, 5);
        mix(&mut signal, 20000, &tap(48000, &[(277.2, 0.4, 0.025), (410.0, 0.1, 0.02)], 0.5));
        let (hits, _) = listen(&mut Tuner::new(), &signal, 48000);
        assert_eq!(hits.len(), 1);
        assert!((hits[0].hz - 277.2).abs() < 1.5, "read as {}", hits[0].hz);
    }

    #[test]
    fn reads_every_tap_of_a_row() {
        let pitches = [180.0, 184.5, 176.2, 181.1];
        let mut signal = room(48000, 4.0, 0.003, 11);
        for (i, pitch) in pitches.iter().enumerate() {
            mix(&mut signal, 24000 + i * 38400, &tap(48000, &[(*pitch, 0.4, 0.1), (pitch * 1.6, 0.1, 0.05)], 0.6));
        }
        let (hits, _) = listen(&mut Tuner::new(), &signal, 48000);
        assert_eq!(hits.len(), pitches.len(), "{hits:?}");
        for (hit, pitch) in hits.iter().zip(pitches) { assert!((hit.hz - pitch).abs() < 0.4, "{pitch} read as {}", hit.hz); }
    }

    #[test]
    fn says_nothing_in_a_noisy_room() {
        // Steady noise, also loud noise, is not a tap.
        let (hits, unclear) = listen(&mut Tuner::new(), &room(48000, 3.0, 0.2, 13), 48000);
        assert!(hits.is_empty() && unclear == 0, "{hits:?}, {unclear} unclear");
    }

    #[test]
    fn a_tap_without_a_pitch_is_unclear() {
        // A burst of noise: a clap, a stick on the rim.
        let mut signal = room(48000, 1.5, 0.002, 17);
        let burst: Vec<f32> = room(48000, 0.3, 0.6, 19).iter().enumerate().map(|(i, x)| x * (-(i as f32) / 2400.0).exp()).collect();
        mix(&mut signal, 24000, &burst);
        let (hits, unclear) = listen(&mut Tuner::new(), &signal, 48000);
        assert!(hits.is_empty(), "{hits:?}");
        assert_eq!(unclear, 1);
    }

    #[test]
    fn too_quiet_a_tap_is_left_alone() {
        let mut signal = room(48000, 1.5, 0.0005, 23);
        mix(&mut signal, 24000, &tap(48000, &[(200.0, 0.5, 0.1)], 0.6).iter().map(|x| x * 0.004).collect::<Vec<_>>());
        let mut tuner = Tuner::new();
        let (hits, _) = listen(&mut tuner, &signal, 48000);
        assert!(hits.is_empty(), "{hits:?}");
        // With the threshold lowered it is taken.
        tuner.configure(Settings { threshold_db: -70.0, ..Settings::default() });
        tuner.reset();
        let (hits, _) = listen(&mut tuner, &signal, 48000);
        assert_eq!(hits.len(), 1);
        assert!((hits[0].hz - 200.0).abs() < 0.5);
    }

    #[test]
    fn the_focus_picks_the_partial_near_it() {
        // The overtone is the loudest; the lug pitch is wanted.
        let mut signal = room(48000, 1.5, 0.002, 29);
        mix(&mut signal, 24000, &tap(48000, &[(150.0, 0.2, 0.1), (262.0, 0.5, 0.1)], 0.6));
        let mut tuner = Tuner::new();
        let (hits, _) = listen(&mut tuner, &signal, 48000);
        assert!((hits[0].hz - 262.0).abs() < 0.4);
        assert_eq!(hits[0].partials.len(), 2);
        assert!((hits[0].partials[1].hz - 150.0).abs() < 0.5 && hits[0].partials[1].db < -6.0);
        tuner.configure(Settings { focus_hz: Some(155.0), ..Settings::default() });
        tuner.reset();
        let (hits, _) = listen(&mut tuner, &signal, 48000);
        assert!((hits[0].hz - 150.0).abs() < 0.4, "read as {}", hits[0].hz);
    }

    #[test]
    fn lowest_takes_the_note_under_an_equal_overtone() {
        let mut signal = room(48000, 1.5, 0.002, 31);
        mix(&mut signal, 24000, &tap(48000, &[(110.0, 0.35, 0.15), (187.0, 0.45, 0.1)], 0.6));
        let mut tuner = Tuner::new();
        tuner.configure(Settings { lowest: true, ..Settings::default() });
        let (hits, _) = listen(&mut tuner, &signal, 48000);
        assert!((hits[0].hz - 110.0).abs() < 0.4, "read as {}", hits[0].hz);
    }

    #[test]
    fn the_range_shuts_out_what_lies_outside() {
        // Mains hum under a kick drum, and a ring above the range.
        let mut signal = room(48000, 1.5, 0.002, 37);
        mix(&mut signal, 24000, &tap(48000, &[(25.0, 0.6, 0.2), (58.0, 0.3, 0.15), (1500.0, 0.6, 0.2)], 0.6));
        let (hits, _) = listen(&mut Tuner::new(), &signal, 48000);
        assert!((hits[0].hz - 58.0).abs() < 0.5, "read as {}", hits[0].hz);
    }

    #[test]
    fn odd_input_does_no_harm() {
        let mut tuner = Tuner::new();
        assert!(tuner.feed(&[], 48000).hit.is_none());
        assert!(tuner.feed(&[f32::NAN, f32::INFINITY, 0.5], 48000).hit.is_none());
        assert!(tuner.feed(&[0.5; 100], 0).hit.is_none());
        tuner.configure(Settings { min_hz: f32::NAN, max_hz: -4.0, focus_hz: Some(f32::NAN), lowest: false, threshold_db: 900.0 });
        let mut signal = room(48000, 1.5, 0.002, 41);
        mix(&mut signal, 24000, &tap(48000, &[(200.0, 0.5, 0.1)], 0.6));
        // Settings out of every range are pulled into it: 30 to 40 Hz and a threshold of -6 dB here.
        let (hits, _) = listen(&mut tuner, &signal, 48000);
        assert!(hits.is_empty());
        tuner.configure(Settings::default());
        tuner.reset();
        let (hits, _) = listen(&mut tuner, &signal, 48000);
        assert_eq!(hits.len(), 1);
    }
}
