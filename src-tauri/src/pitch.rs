//! Pitches as notes: A4 is 440 Hz, twelve equal steps to the octave.

use serde::Serialize;

const NAMES: [&str; 12] = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/// The note nearest to a pitch, and how far the pitch is from it.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Note {
    /// "C#" and the like; the page writes the sharp sign.
    pub name: &'static str,
    /// C4 is middle C.
    pub octave: i32,
    /// From -50 (flat) to +50 (sharp).
    pub cents: f32,
}

/// The pitch as a number of semitones, 69 for A4.
pub fn steps(hz: f32) -> f32 {
    69.0 + 12.0 * (hz.max(1.0) / 440.0).log2()
}

pub fn hz(steps: f32) -> f32 {
    440.0 * 2f32.powf((steps - 69.0) / 12.0)
}

pub fn note(hz: f32) -> Note {
    let steps = steps(hz);
    let nearest = steps.round();
    let index = nearest as i32;
    Note { name: NAMES[index.rem_euclid(12) as usize], octave: index.div_euclid(12) - 1, cents: (steps - nearest) * 100.0 }
}

/// "C#3" as its number of semitones.
#[cfg(test)]
pub fn named(text: &str) -> Option<f32> {
    let split = text.find(|c: char| c.is_ascii_digit() || c == '-')?;
    let index = NAMES.iter().position(|name| *name == &text[..split])?;
    let octave: i32 = text[split..].parse().ok()?;
    Some(((octave + 1) * 12 + index as i32) as f32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_the_notes() {
        assert_eq!(note(440.0), Note { name: "A", octave: 4, cents: 0.0 });
        let c = note(261.63);
        assert_eq!((c.name, c.octave), ("C", 4));
        assert!(c.cents.abs() < 0.1);
        let low = note(41.2);
        assert_eq!((low.name, low.octave), ("E", 1));
        // A quarter tone above G#2 belongs to neither; a little less is still G#.
        let between = note(hz(44.45));
        assert_eq!((between.name, between.octave), ("G#", 2));
        assert!((between.cents - 45.0).abs() < 0.1);
    }

    #[test]
    fn goes_there_and_back() {
        assert!((hz(named("A4").unwrap()) - 440.0).abs() < 1e-3);
        assert!((hz(named("C#3").unwrap()) - 138.59).abs() < 0.01);
        assert!((steps(150.0) - steps(100.0) - 7.02).abs() < 0.01);
        assert_eq!(named("H2"), None);
    }
}
