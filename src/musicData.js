// Music data. Numbers only, so the music can be changed without touching the player.
//
// A track is one loop of synchronized stems that always play together. Only their gains
// change, so layers can come and go at any moment without clashing (vertical layering).
// Loop points live here in bars, never taken from a file's length, because MP3 and AAC
// files carry silent padding that would break a loop.
//
// Act 1 is one tempo (128, felt at 64) and one key (D minor), measured from the main theme
// experiment. The stems are placeholder tones made in code until the real ones exist:
//   bed:   the building itself (sustained harmony). Always on in Act 1.
//   pulse: even eighths and a struck metal on beats 1 and 3. Motion for fights.
//   edge:  low drum and swells. Only for elites and the boss.

export const TRACKS = {
    act1: {
        bpm: 128,
        beatsPerBar: 4,
        bars: 8,
        stems: [ 'bed', 'pulse', 'edge' ],
        // Files to use instead of the code tones, once they exist: { bed: 'music/act1_bed', ... }
        // (the player tries .m4a or .ogg after the name). Empty means placeholder tones.
        files: {},
        placeholder: true
    }
};

// What each game moment asks for. Gains are 0 to 1 per stem. `tone` darkens the mix with
// a low-pass filter (Hz); `level` is the whole track's loudness.
export const MODES = {
    silent: { track: null },
    menu: { track: 'act1', gains: { bed: 1, pulse: 0, edge: 0 }, tone: 1400, level: 0.7 },
    map: { track: 'act1', gains: { bed: 1, pulse: 0, edge: 0 }, tone: 2200, level: 0.85 },
    fight: { track: 'act1', gains: { bed: 1, pulse: 1, edge: 0 }, tone: 20000, level: 1 },
    elite: { track: 'act1', gains: { bed: 1, pulse: 1, edge: 1 }, tone: 20000, level: 1 },
    // No boss track yet: the Carillon gets the elite layers until it has its own. Quieter, because
    // organ, bells and drums cover the same range as the boss's bell, his steps and the beam.
    boss: { track: 'act1', gains: { bed: 1, pulse: 1, edge: 1 }, tone: 20000, level: 0.7 }
};

// Higher wins while a fight is still on: a boss can't be talked down to a plain fight.
export const PRIORITY = { silent: 0, menu: 1, map: 2, fight: 3, elite: 4, boss: 5 };

export const TIMING = {
    layerFade: 1, // beats: a layer comes in or out over one beat, straight away
    trackFade: 1, // beats: crossfade between tracks
    maxWaitBars: 1, // a track change waits for the next bar line, never longer than this
    deathFade: 1, // seconds: the music falls away when Carré shatters
    pauseTone: 900, // Hz: the pause menu sounds muffled
    pauseLevel: 0.5, // and quieter (about -6 dB)
    hideFade: 0.25 // seconds: fade out before the tab sleeps
};

// The audio-player path plays one premixed file per layer mix, made from CC0 samples by
// scripts/compose-placeholder.py (organ and choir bed; drums and low strings for fights; timpani,
// toms, cymbals and a high choir line for elites).
// A mode picks the richest mix whose layers it asks for.
export const MIXES = {
    bed: { bed: 1, pulse: 0, edge: 0 },
    pulse: { bed: 1, pulse: 1, edge: 0 },
    full: { bed: 1, pulse: 1, edge: 1 }
};
export const MUSIC_FILES = 'audio/act1_';
// How much louder the files are than the code tones, so both paths sit at the same level.
export const MUSIC_FILE_SCALE = 1.25;

// Music bus level at full volume, matched by ear against the effects bus (0.35).
export const MUSIC_HEADROOM = 0.3;
