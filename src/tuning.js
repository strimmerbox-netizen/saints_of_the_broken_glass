// Every number lives here, so tuning is an edit, not a code change.
// Light-system values come from the design doc (Main design, "The light system"
// and "Carré's kit"). Values marked GUESS are prototype starting points.
export const TUNING = {
    arena: { width: 1280, height: 720, wall: 24 },

    player: {
        radius: 13,
        speed: 230,            // GUESS
        accel: 3200,           // GUESS
        decel: 3800,           // GUESS
        integrity: 100,        // doc
        hurtInvuln: 0.6,       // GUESS
        dash: {
            speed: 880,        // GUESS
            duration: 0.16,    // GUESS
            cooldown: 0.9,     // GUESS
            invulnExtra: 0.05, // GUESS
            buffer: 0.15       // input buffering window
        }
    },

    light: {
        maxArdor: 100,
        startArdor: 30,         // doc: each fight starts at no less than 30
        shaftFill: 40,          // doc: per second, only while the beam is off
        beamDrain: 20,          // doc: per second
        moteValue: 3,           // doc
        moteValueInShaft: 10,   // doc: a Lapsed killed inside a shaft
        motePickupRadius: 70,   // GUESS
        moteLife: 6,            // GUESS
        beam: {
            dps: 48,            // GUESS
            maxLen: 1920,       // doc: about one and a half screen widths
            bendDeg: 25,        // doc
            maxGlassBends: 4,   // doc
            maxTotal: 6         // doc: bends plus reflections
        },
        litter: {
            life: 4,            // doc
            max: 30,            // doc
            length: 30,         // GUESS
            toolLife: 2         // doc: Shardcast misses
        },
        flare: {
            cooldown: 10,       // doc
            baseRadius: 70,     // GUESS
            radiusPerArdor: 1.6,// GUESS
            baseDamage: 6,      // GUESS
            damagePerArdor: 0.9,// GUESS
            knockback: 520,     // GUESS
            emptyShove: 260     // doc: even empty, a small shove
        },
        shardcast: {
            interval: 1.2,      // doc
            damage: 6,          // GUESS, aims for about 15% of damage
            speed: 620,
            range: 520
        },
        shardlingChaseMin: 0.85,// GUESS: speed multiplier at an empty gauge
        shardlingChaseMax: 1.3  // GUESS: speed multiplier at a full gauge
    },

    // Plain auto-fire version: no shafts, no Ardor, no beam, no Flare.
    auto: {
        interval: 0.3,          // GUESS
        damage: 11,             // GUESS
        speed: 720,
        range: 600,
        pierce: 1
    },

    enemies: {
        shardling: {
            radius: 7, hp: 5, speed: 150, contactDamage: 5,
            separation: 16, knockbackTaken: 1.4
        },
        hollow: {
            radius: 16, hp: 40, speed: 48, grabDamage: 12,
            grabRange: 34, grabReach: 42, grabWindup: 0.55, grabCooldown: 1.4,
            grabSlow: 0.45, grabSlowTime: 0.6, knockbackTaken: 0.6,
            shaftSeekRange: 280 // in the light version, drift to shafts when the player is farther than this
        }
    },

    fight: {
        seed: 1337,
        length: 80,             // seconds of spawning; the fight ends when the last enemy falls
        spawnWarning: 0.9,      // telegraph before a group appears
        maxAlive: 45,
        waves: [
            { t: 1, type: 'shardling', n: 6 },
            { t: 3, type: 'hollow', n: 3 },
            { t: 8, type: 'shardling', n: 8 },
            { t: 12, type: 'hollow', n: 4 },
            { t: 18, type: 'shardling', n: 8 },
            { t: 21, type: 'shardling', n: 6 },
            { t: 25, type: 'hollow', n: 5 },
            { t: 31, type: 'shardling', n: 10 },
            { t: 35, type: 'hollow', n: 5 },
            { t: 41, type: 'shardling', n: 10 },
            { t: 43, type: 'shardling', n: 8 },
            { t: 47, type: 'hollow', n: 6 },
            { t: 53, type: 'shardling', n: 12 },
            { t: 57, type: 'hollow', n: 6 },
            { t: 63, type: 'shardling', n: 12 },
            { t: 65, type: 'shardling', n: 10 },
            { t: 69, type: 'hollow', n: 7 },
            { t: 75, type: 'shardling', n: 14 }
        ]
    },

    feel: {
        hitStopFlare: 0.06,
        hitStopHurt: 0.08,
        hitStopHollowKill: 0.025,
        hitFlash: 0.07,
        shakeMax: 0.006
    },

    // Grey-box layout: stone pillars, lead walls that reflect, and window shafts.
    layout: {
        pillars: [
            { x: 380, y: 230, r: 24 }, { x: 900, y: 230, r: 24 },
            { x: 380, y: 490, r: 24 }, { x: 900, y: 490, r: 24 }
        ],
        leadWalls: [
            { ax: 600, ay: 120, bx: 680, by: 120 },
            { ax: 600, ay: 600, bx: 680, by: 600 },
            { ax: 160, ay: 330, bx: 160, by: 390 },
            { ax: 1120, ay: 330, bx: 1120, by: 390 }
        ],
        shafts: [
            { x: 210, y: 110, w: 110, h: 130 },
            { x: 960, y: 480, w: 110, h: 130 },
            { x: 585, y: 300, w: 110, h: 120 }
        ]
    }
};
