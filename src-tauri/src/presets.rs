//! What a drum should be tuned to.
//!
//! The numbers are the starting points Overtone Labs publish for the Tune-Bot:
//!
//! * the *Drum-Set Tuning Guide* (tune-bot.com/tunebottuningguide.pdf): which notes suit which
//!   tom, the 14" snare table, the bass drum table;
//! * the tuning calculator on tune-bot.com: the note each tom size sits at by itself, and how far
//!   the two heads stand from the drum's note for more or less sustain.
//!
//! Two other tuner apps were looked at, Drumtune PRO and Ultimate Drum Tune. Neither publishes its
//! tables, and neither has a setting for the shell's wood.
//!
//! Nobody publishes numbers for the wood, in fact: drum makers and reviewers describe maple, birch
//! and oak in words only. The semitone each shell moves the kit by (`Shell::semitones`) is this
//! app's reading of those words, a place to start from and not a measurement. README.md has the
//! sources.

use serde::{Deserialize, Serialize};

use crate::pitch::{self, Note};

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Kind { Kick, Snare, Tom }

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Shell { Maple, Birch, Oak }

impl Shell {
    /// Maple is the wood the published tunings are usually played on, and stays where they are.
    /// Birch, bright and short, is said to like it a little higher; oak, with its low and loud
    /// note, a little lower.
    pub fn semitones(self) -> i32 {
        match self { Shell::Maple => 0, Shell::Birch => 1, Shell::Oak => -1 }
    }
}

/// How high the whole kit sits: low for rock, high for jazz.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Tuning { Low, Medium, High }

/// How long the toms ring: the further apart the two heads, the shorter.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Sustain { Max, Long, Medium, Short }

impl Sustain {
    /// The lug pitch of the batter and of the resonant head, as multiples of the drum's note.
    /// From the Tune-Bot calculator, batter head lower: the two always multiply to 1.72 squared.
    fn heads(self) -> (f32, f32) {
        match self {
            Sustain::Max => (1.72, 1.72),
            Sustain::Long => (1.667, 1.775),
            Sustain::Medium => (1.5, 1.972),
            Sustain::Short => (1.33, 2.224),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Drum {
    pub kind: Kind,
    /// The diameter in inches.
    pub size: u32,
}

#[derive(Deserialize, Clone, Debug)]
pub struct Kit {
    pub shell: Shell,
    pub tuning: Tuning,
    pub sustain: Sustain,
    pub drums: Vec<Drum>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    pub kind: Kind,
    pub size: u32,
    /// The drum's note: what a hit in the centre sounds, both heads free.
    pub hz: f32,
    pub note: Note,
    /// The lug pitches: a tap an inch from a lug, the other head muted.
    pub batter_hz: f32,
    pub resonant_hz: f32,
    /// How many lugs a drum of this size usually has.
    pub lugs: u32,
    /// No table was published for this size; the values are carried over from the nearest one.
    pub estimated: bool,
    /// Where the tuner looks: for a lug pitch, and for the drum's note.
    pub lug_range: [f32; 2],
    pub note_range: [f32; 2],
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    /// One target per drum of the kit, in the kit's order.
    pub drums: Vec<Target>,
    /// The semitones from one tom to the next smaller one, with two toms or more.
    pub tom_step: Option<i32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KindInfo { kind: Kind, sizes: &'static [u32] }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellInfo { shell: Shell, semitones: i32 }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    kinds: Vec<KindInfo>,
    shells: Vec<ShellInfo>,
    tunings: [Tuning; 3],
    sustains: [Sustain; 4],
    /// The kit a new installation starts with.
    kit: Vec<Drum>,
    /// A reading counts as in tune within `good` Hz of the target and as near within `near`.
    good_hz: f32,
    near_hz: f32,
    /// With the filter on, the tuner hears this much to either side of the target (a ratio).
    filter_span: f32,
}

const KICKS: &[u32] = &[18, 20, 22, 24];
const SNARES: &[u32] = &[12, 13, 14];
const TOMS: &[u32] = &[8, 10, 12, 13, 14, 15, 16, 18];
pub const MAX_DRUMS: usize = 16;

pub fn catalog() -> Catalog {
    Catalog {
        kinds: vec![KindInfo { kind: Kind::Kick, sizes: KICKS }, KindInfo { kind: Kind::Snare, sizes: SNARES }, KindInfo { kind: Kind::Tom, sizes: TOMS }],
        shells: [Shell::Maple, Shell::Birch, Shell::Oak].map(|shell| ShellInfo { shell, semitones: shell.semitones() }).into(),
        tunings: [Tuning::Low, Tuning::Medium, Tuning::High],
        sustains: [Sustain::Max, Sustain::Long, Sustain::Medium, Sustain::Short],
        kit: [(Kind::Kick, 22), (Kind::Snare, 14), (Kind::Tom, 10), (Kind::Tom, 12), (Kind::Tom, 16)].map(|(kind, size)| Drum { kind, size }).into(),
        good_hz: 1.0,
        near_hz: 4.0,
        filter_span: crate::tuner::FOCUS_SPAN,
    }
}

/// The note a tom of this size sits at by itself, in semitones (A4 = 69): 18" B1, 16" D2, 15" E2,
/// 14" F2, 13" G2, 12" A#2, 10" D3, 8" G3. The Tune-Bot calculator starts a kit from these.
fn tom_home(size: u32) -> Option<i32> {
    Some(match size { 18 => 35, 16 => 38, 15 => 40, 14 => 41, 13 => 43, 12 => 46, 10 => 50, 8 => 55, _ => return None })
}

/// The bass drum table of the guide, from C1 (24) to G1 (31): the lug pitch of the batter head
/// and of the resonant head, a fifth above it.
const KICK_LOWEST: i32 = 24;
const KICK_HEADS: [(f32, f32); 8] = [(49.0, 74.0), (52.0, 78.0), (55.0, 82.0), (58.0, 87.0), (61.0, 91.0), (64.0, 96.0), (68.0, 101.0), (71.0, 107.0)];

/// The 14" snare table of the guide, from E3 (52) to A#3 (58): the batter head and the snare
/// side. The snare side stays at or under 400 Hz, so from G#3 up the two move closer together.
const SNARE_LOWEST: i32 = 52;
const SNARE_HEADS: [(f32, f32); 7] = [(229.0, 343.0), (240.0, 359.0), (252.0, 378.0), (266.0, 398.0), (299.0, 398.0), (318.0, 400.0), (356.0, 400.0)];

/// The semitones between neighbouring toms: thirds or fourths as in the guide, whichever brings
/// the smallest tom nearest to its own note when the largest sits at its own. Two toms may also
/// stand a fifth apart.
fn tom_step(sizes: &[u32]) -> Option<i32> {
    let (largest, smallest) = (tom_home(*sizes.first()?)?, tom_home(*sizes.last()?)?);
    let gaps = sizes.len() as i32 - 1;
    if gaps < 1 { return None; }
    let steps: &[i32] = if gaps == 1 { &[3, 4, 5, 7] } else { &[3, 4, 5] };
    steps.iter().copied().min_by_key(|step| (step * gaps - (smallest - largest)).abs())
}

pub fn plan(kit: &Kit) -> Result<Plan, String> {
    if kit.drums.len() > MAX_DRUMS { return Err("That is more drums than a kit holds.".into()); }
    let offered = |drum: &Drum| match drum.kind { Kind::Kick => KICKS, Kind::Snare => SNARES, Kind::Tom => TOMS }.contains(&drum.size);
    if let Some(odd) = kit.drums.iter().find(|drum| !offered(drum)) { return Err(format!("There is no {}\" drum of that kind here.", odd.size)); }

    // The toms are tuned as a set: the largest at its own note, the others in equal steps above it.
    let mut toms: Vec<u32> = kit.drums.iter().filter(|drum| drum.kind == Kind::Tom).map(|drum| drum.size).collect();
    toms.sort_unstable_by(|a, b| b.cmp(a));
    toms.dedup();
    let step = tom_step(&toms);
    let shell = kit.shell.semitones();
    let level = match kit.tuning { Tuning::Low => -1, Tuning::Medium => 0, Tuning::High => 1 };

    let drums = kit.drums.iter().map(|drum| {
        let lugs = lug_count(*drum);
        match drum.kind {
            Kind::Tom => {
                let place = toms.iter().position(|size| *size == drum.size).unwrap_or(0) as i32;
                let steps = tom_home(toms[0]).unwrap_or(38) + place * step.unwrap_or(0) + 2 * level + shell;
                let hz = pitch::hz(steps as f32);
                let (batter, resonant) = kit.sustain.heads();
                target(*drum, hz, (hz * batter).round(), (hz * resonant).round(), lugs, false, [40.0, 650.0], [40.0, 420.0])
            }
            Kind::Snare => {
                // G3 for a 14" drum; a smaller one a semitone higher per inch, which is this app's guess.
                let top = SNARE_LOWEST + SNARE_HEADS.len() as i32 - 1;
                let steps = (55 + (14 - drum.size as i32) + 2 * level + shell).clamp(SNARE_LOWEST, top);
                let (batter, resonant) = SNARE_HEADS[(steps - SNARE_LOWEST) as usize];
                target(*drum, pitch::hz(steps as f32), batter, resonant, lugs, drum.size != 14, [90.0, 700.0], [90.0, 450.0])
            }
            Kind::Kick => {
                // 24" C#1, 22" D#1, 20" F1, 18" G1: the middle of what the guide gives each size.
                let steps = (25 + (24 - drum.size as i32) + level + shell).max(KICK_LOWEST);
                let hz = pitch::hz(steps as f32);
                let (batter, resonant) = match KICK_HEADS.get((steps - KICK_LOWEST) as usize) {
                    Some(heads) => *heads,
                    // Above the table the heads keep the ratios of its last row.
                    None => { let batter = (hz * 1.45).round(); (batter, (batter * 1.5).round()) }
                };
                target(*drum, hz, batter, resonant, lugs, false, [30.0, 220.0], [30.0, 140.0])
            }
        }
    }).collect();
    Ok(Plan { drums, tom_step: step })
}

#[allow(clippy::too_many_arguments)]
fn target(drum: Drum, hz: f32, batter_hz: f32, resonant_hz: f32, lugs: u32, estimated: bool, lug_range: [f32; 2], note_range: [f32; 2]) -> Target {
    Target { kind: drum.kind, size: drum.size, hz, note: pitch::note(hz), batter_hz, resonant_hz, lugs, estimated, lug_range, note_range }
}

fn lug_count(drum: Drum) -> u32 {
    match (drum.kind, drum.size) {
        (Kind::Kick, size) => if size >= 22 { 10 } else { 8 },
        (Kind::Snare, size) => if size >= 14 { 10 } else { 8 },
        (Kind::Tom, 8) => 5,
        (Kind::Tom, size) => if size >= 14 { 8 } else { 6 },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kit(shell: Shell, tuning: Tuning, sustain: Sustain, drums: &[(Kind, u32)]) -> Kit {
        Kit { shell, tuning, sustain, drums: drums.iter().map(|&(kind, size)| Drum { kind, size }).collect() }
    }

    fn toms(sizes: &[u32]) -> Vec<String> {
        let drums: Vec<(Kind, u32)> = sizes.iter().map(|size| (Kind::Tom, *size)).collect();
        let plan = plan(&kit(Shell::Maple, Tuning::Medium, Sustain::Max, &drums)).unwrap();
        plan.drums.iter().map(|target| format!("{}{}", target.note.name, target.note.octave)).collect()
    }

    #[test]
    fn toms_stand_in_the_intervals_of_the_guide() {
        // The guide's own columns: fourths for 10/12/16, a fifth for two toms.
        assert_eq!(toms(&[10, 12, 16]), ["C3", "G2", "D2"]);
        assert_eq!(toms(&[10, 14]), ["C3", "F2"]);
        assert_eq!(toms(&[12, 16]), ["A2", "D2"]);
        // Major thirds where the sizes lie close; the calculator gives the same for 10/12/14/16.
        assert_eq!(toms(&[10, 12, 14, 16]), ["D3", "A#2", "F#2", "D2"]);
        assert_eq!(toms(&[12, 13, 16]), ["A#2", "F#2", "D2"]);
        assert_eq!(toms(&[8, 10, 12, 14, 16]), ["F#3", "D3", "A#2", "F#2", "D2"]);
        // Six toms from 8" to 16": minor thirds, or the small ones would be out of reach.
        assert_eq!(toms(&[8, 10, 12, 13, 14, 16]), ["F3", "D3", "B2", "G#2", "F2", "D2"]);
        // One tom sits at its own note, and so do two of the same size.
        assert_eq!(toms(&[13]), ["G2"]);
        assert_eq!(toms(&[16, 16]), ["D2", "D2"]);
        // The order in the kit does not matter.
        assert_eq!(toms(&[16, 10, 12]), ["D2", "C3", "G2"]);
    }

    #[test]
    fn tom_heads_follow_the_sustain() {
        // The calculator's own numbers for a 12" tom by itself, A#2 at 116.5 Hz.
        for (sustain, batter, resonant) in [(Sustain::Max, 200.0, 200.0), (Sustain::Long, 194.0, 207.0), (Sustain::Medium, 175.0, 230.0), (Sustain::Short, 155.0, 259.0)] {
            let plan = plan(&kit(Shell::Maple, Tuning::Medium, sustain, &[(Kind::Tom, 12)])).unwrap();
            assert_eq!((plan.drums[0].batter_hz, plan.drums[0].resonant_hz), (batter, resonant), "{sustain:?}");
            assert!((plan.drums[0].hz - 116.54).abs() < 0.01);
        }
    }

    #[test]
    fn snare_and_kick_come_from_the_tables() {
        let drums = [(Kind::Kick, 22), (Kind::Snare, 14)];
        let medium = plan(&kit(Shell::Maple, Tuning::Medium, Sustain::Long, &drums)).unwrap();
        // 22" at D#1: 58 and 87 Hz. 14" snare at G3: 266 and 398 Hz.
        assert_eq!((medium.drums[0].note.name, medium.drums[0].note.octave, medium.drums[0].batter_hz, medium.drums[0].resonant_hz), ("D#", 1, 58.0, 87.0));
        assert_eq!((medium.drums[1].note.name, medium.drums[1].note.octave, medium.drums[1].batter_hz, medium.drums[1].resonant_hz), ("G", 3, 266.0, 398.0));
        assert!(!medium.drums[1].estimated && medium.tom_step.is_none());
        // The lowest and the highest the choices reach stay inside the tables.
        let low = plan(&kit(Shell::Oak, Tuning::Low, Sustain::Long, &drums)).unwrap();
        assert_eq!((low.drums[0].note.name, low.drums[0].batter_hz), ("C#", 52.0));
        assert_eq!((low.drums[1].note.name, low.drums[1].batter_hz, low.drums[1].resonant_hz), ("E", 229.0, 343.0));
        let high = plan(&kit(Shell::Birch, Tuning::High, Sustain::Long, &drums)).unwrap();
        assert_eq!((high.drums[0].note.name, high.drums[0].batter_hz), ("F", 64.0));
        assert_eq!((high.drums[1].note.name, high.drums[1].batter_hz, high.drums[1].resonant_hz), ("A#", 356.0, 400.0));
    }

    #[test]
    fn sizes_off_the_tables_are_marked() {
        let plan = plan(&kit(Shell::Birch, Tuning::High, Sustain::Long, &[(Kind::Snare, 12), (Kind::Kick, 18), (Kind::Kick, 24)])).unwrap();
        // A 12" snare would go above the table; it stops at its top and says it is a guess.
        assert!(plan.drums[0].estimated);
        assert_eq!((plan.drums[0].note.name, plan.drums[0].resonant_hz), ("A#", 400.0));
        // An 18" kick at A1, above the table: the heads keep its ratios.
        assert_eq!((plan.drums[1].note.name, plan.drums[1].batter_hz, plan.drums[1].resonant_hz), ("A", 80.0, 120.0));
        // A 24" oak kick tuned low would fall under C1; it stays there.
        let low = super::plan(&kit(Shell::Oak, Tuning::Low, Sustain::Long, &[(Kind::Kick, 24)])).unwrap();
        assert_eq!((low.drums[0].note.name, low.drums[0].note.octave, low.drums[0].batter_hz), ("C", 1, 49.0));
    }

    #[test]
    fn the_shell_moves_the_kit_by_a_semitone() {
        let drums = [(Kind::Tom, 10), (Kind::Tom, 12), (Kind::Tom, 16)];
        let note = |shell, tuning| {
            let plan = plan(&kit(shell, tuning, Sustain::Long, &drums)).unwrap();
            pitch::steps(plan.drums[2].hz).round() as i32
        };
        assert_eq!(note(Shell::Maple, Tuning::Medium), 38);
        assert_eq!(note(Shell::Birch, Tuning::Medium), 39);
        assert_eq!(note(Shell::Oak, Tuning::Medium), 37);
        assert_eq!(note(Shell::Maple, Tuning::Low), 36);
        assert_eq!(note(Shell::Maple, Tuning::High), 40);
    }

    #[test]
    fn what_is_not_a_drum_is_refused() {
        assert!(plan(&kit(Shell::Maple, Tuning::Medium, Sustain::Long, &[(Kind::Tom, 11)])).is_err());
        assert!(plan(&kit(Shell::Maple, Tuning::Medium, Sustain::Long, &[(Kind::Kick, 14)])).is_err());
        assert!(plan(&kit(Shell::Maple, Tuning::Medium, Sustain::Long, &[(Kind::Tom, 12); 17])).is_err());
        assert!(plan(&kit(Shell::Maple, Tuning::Medium, Sustain::Long, &[])).unwrap().drums.is_empty());
    }

    #[test]
    fn every_target_can_be_heard() {
        // Whatever is chosen, the targets lie inside the range the tuner searches.
        for shell in [Shell::Maple, Shell::Birch, Shell::Oak] {
            for tuning in [Tuning::Low, Tuning::Medium, Tuning::High] {
                for sustain in [Sustain::Max, Sustain::Long, Sustain::Medium, Sustain::Short] {
                    let mut drums: Vec<(Kind, u32)> = KICKS.iter().map(|size| (Kind::Kick, *size)).collect();
                    drums.extend(SNARES.iter().map(|size| (Kind::Snare, *size)));
                    drums.extend(TOMS.iter().map(|size| (Kind::Tom, *size)));
                    for target in plan(&kit(shell, tuning, sustain, &drums)).unwrap().drums {
                        let inside = |hz: f32, range: [f32; 2]| hz > range[0] * 1.05 && hz < range[1] / 1.05;
                        assert!(inside(target.batter_hz, target.lug_range) && inside(target.resonant_hz, target.lug_range), "{target:?}");
                        assert!(inside(target.hz, target.note_range), "{target:?}");
                    }
                }
            }
        }
    }
}
