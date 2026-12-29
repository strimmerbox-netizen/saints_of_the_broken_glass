// The Lapsed's grab, in three painted poses facing right: ready, reared back, and thrown forward with both
// hands closing. The game does the moving between them, so the blow lands in a single picture.
export const GRAB = { keys: [ 'lapsed_grab0', 'lapsed_grab1', 'lapsed_grab2' ], tall: 150.3, ox: 0.4265, oy: 0.8925,
    chest: [ [ 0.527, 0.377 ], [ 0.359, 0.31 ], null ] };      // his light, across and down; his arms hide it in the grab
export const HOLD = 0.2;        // seconds the closed hands stay on screen after the blow
const BACK = 0.35;              // seconds to settle into the ready pose after that

const ease = (k) => { const x = Math.max(0, Math.min(1, k)); return x * x * (3 - 2 * x); };

// wind: how far through the wind-up, 0 to 1, or null. since: seconds since the blow landed. t: his own clock.
// Gives the pose, how far he is moved toward his target, and his stretch and lean.
export function grabPose (wind, since, t)
{
    if (wind !== null)
    {
        // A quick dip, then he rears back and strains there until it comes.
        if (wind < 0.16) { return { pose: 0, push: -5 * wind / 0.16, sx: 1.03, sy: 0.95, lean: 0 }; }
        const k = ease((wind - 0.16) / 0.5);
        return { pose: 1, push: -5 - 11 * k, sx: 1 - 0.02 * k, sy: 1 + 0.03 * k, lean: -0.05 * k + 0.008 * k * Math.sin(t * 46) };
    }
    if (since < HOLD) { return { pose: 2, push: -6 - 4 * ease(since / HOLD), sx: 1.06 - 0.06 * ease(since / 0.1), sy: 0.96 + 0.04 * ease(since / 0.1), lean: 0 }; }
    const back = 1 - ease((since - HOLD) / BACK);
    const breath = Math.sin(t * 2.6);
    return { pose: 0, push: -10 * back, sx: 1 - 0.006 * breath, sy: 1 + 0.012 * breath - 0.04 * back, lean: 0.07 * back + 0.012 * Math.sin(t * 1.3) };
}
