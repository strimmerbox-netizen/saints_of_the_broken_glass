// The Lapsed beside the bell, hauling on their ropes. The sheet has two moves of 28 frames, facing
// right: the pull, from arms out to thrown back, and the reach back out. John painted five poses over a
// Blender model, and the frames between them were made from those paintings
// (art/enemies/blender/inbetween.py in project files).
export const PULL = 28;                     // frames in each move
export const HAUL = { key: 'foe_lapsed_haul', file: 'lapsed_haul.webp', w: 324, h: 308, tall: 139.4, ox: 0.333, oy: 0.937 };

// Where the rope leaves the picture and where his chest light sits, across and down, 0 to 1.
export const ROPE_END = [ [ 0.972, 0.535 ], [ 0.972, 0.535 ], [ 0.972, 0.534 ], [ 0.969, 0.534 ], [ 0.963, 0.533 ], [ 0.954, 0.532 ], [ 0.944, 0.531 ], [ 0.932, 0.529 ], [ 0.918, 0.528 ], [ 0.902, 0.526 ], [ 0.885, 0.523 ], [ 0.868, 0.521 ], [ 0.850, 0.519 ], [ 0.831, 0.516 ], [ 0.811, 0.514 ], [ 0.792, 0.511 ], [ 0.773, 0.509 ], [ 0.754, 0.507 ], [ 0.737, 0.504 ], [ 0.720, 0.502 ], [ 0.704, 0.500 ], [ 0.689, 0.498 ], [ 0.676, 0.496 ], [ 0.665, 0.495 ], [ 0.656, 0.494 ], [ 0.649, 0.493 ], [ 0.645, 0.492 ], [ 0.643, 0.492 ], [ 0.643, 0.492 ], [ 0.645, 0.492 ], [ 0.649, 0.493 ], [ 0.656, 0.494 ], [ 0.665, 0.495 ], [ 0.677, 0.496 ], [ 0.690, 0.498 ], [ 0.705, 0.500 ], [ 0.721, 0.502 ], [ 0.738, 0.504 ], [ 0.756, 0.507 ], [ 0.775, 0.509 ], [ 0.795, 0.512 ], [ 0.814, 0.514 ], [ 0.833, 0.517 ], [ 0.853, 0.519 ], [ 0.871, 0.522 ], [ 0.889, 0.524 ], [ 0.905, 0.526 ], [ 0.921, 0.528 ], [ 0.934, 0.530 ], [ 0.947, 0.531 ], [ 0.957, 0.533 ], [ 0.964, 0.534 ], [ 0.970, 0.534 ], [ 0.972, 0.535 ], [ 0.972, 0.535 ], [ 0.972, 0.535 ] ];
export const CHEST = [ [ 0.496, 0.414 ], [ 0.495, 0.414 ], [ 0.492, 0.414 ], [ 0.486, 0.412 ], [ 0.479, 0.409 ], [ 0.470, 0.406 ], [ 0.459, 0.402 ], [ 0.447, 0.397 ], [ 0.433, 0.392 ], [ 0.418, 0.387 ], [ 0.402, 0.382 ], [ 0.385, 0.377 ], [ 0.368, 0.372 ], [ 0.350, 0.367 ], [ 0.332, 0.363 ], [ 0.314, 0.359 ], [ 0.297, 0.356 ], [ 0.281, 0.354 ], [ 0.266, 0.352 ], [ 0.252, 0.350 ], [ 0.240, 0.349 ], [ 0.230, 0.348 ], [ 0.222, 0.347 ], [ 0.217, 0.346 ], [ 0.214, 0.345 ], [ 0.213, 0.344 ], [ 0.213, 0.342 ], [ 0.213, 0.341 ], [ 0.213, 0.341 ], [ 0.213, 0.341 ], [ 0.213, 0.341 ], [ 0.216, 0.341 ], [ 0.221, 0.341 ], [ 0.229, 0.340 ], [ 0.238, 0.340 ], [ 0.249, 0.341 ], [ 0.262, 0.341 ], [ 0.276, 0.342 ], [ 0.291, 0.344 ], [ 0.308, 0.346 ], [ 0.325, 0.349 ], [ 0.342, 0.353 ], [ 0.359, 0.357 ], [ 0.376, 0.362 ], [ 0.393, 0.367 ], [ 0.408, 0.373 ], [ 0.423, 0.379 ], [ 0.438, 0.384 ], [ 0.450, 0.390 ], [ 0.462, 0.395 ], [ 0.472, 0.400 ], [ 0.480, 0.405 ], [ 0.487, 0.408 ], [ 0.492, 0.411 ], [ 0.495, 0.413 ], [ 0.496, 0.414 ] ];

// One swing of the bell, in seconds from the moment it starts back toward him. He heaves twice as it
// comes, then it drags him out again.
export const SWING = 2 * Math.PI / 0.6;
const HEAVES = [ [ 0, 1.6 ], [ 3.2, 4.8 ] ];
const REACH = [ 2.1, 3.2 ];
const DRAG = [ 5.6, 7.9 ];

const ease = (k) => { const x = Math.max(0, Math.min(1, k)); return x * x * (3 - 2 * x); };
const along = ([ a, b ], t) => (t - a) / (b - a);

// How far into its swing the bell is for a man on that side: 1 has the bell to his right, -1 to his left.
export function swingTime (bellT, side)
{
    return (((bellT * 0.6 - side * Math.PI / 2) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)) / 0.6;
}

// Which frame of the sheet shows him then. He keeps straining while he holds, so he is never still.
export function haulFrame (s)
{
    const at = (move, k) => move * PULL + Math.round(Math.max(0, Math.min(1, k)) * (PULL - 1));
    const strain = 0.07 * (1 - Math.cos(s * 5));
    for (const h of HEAVES) { if (s >= h[0] && s < h[1]) { return at(0, along(h, s)); } }
    if (s >= REACH[0] && s < REACH[1]) { return at(1, along(REACH, s)); }
    if (s >= DRAG[0] && s < DRAG[1]) { return at(1, along(DRAG, s)); }
    return s < DRAG[0] ? at(0, 1 - strain) : at(0, strain);
}

// How hard he has the bell: 0 is free, 1 is hauled right over. It gives late, then rocks back.
export function yank (s)
{
    let y = 0;
    for (const [ a, b ] of HEAVES)
    {
        const mid = a + (b - a) * 0.25;
        if (s < mid) { continue; }
        const after = s - b;
        y += after < 0 ? ease(along([ mid, b ], s)) : Math.exp(-after * 1.5) * Math.cos(after * 4);
    }
    return y;
}

// How slack his rope hangs, 0 to 1. Only the reach between two heaves lets it go loose.
export function slack (s)
{
    return ease((s - REACH[0]) / 0.5) * (1 - ease((s - REACH[1]) / 0.4));
}
