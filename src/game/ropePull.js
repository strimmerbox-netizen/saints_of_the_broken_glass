// The Lapsed beside the bell, hauling on their ropes. The sheet is one move of 28 frames, facing
// right, from arms out to thrown back. John painted five poses over a
// Blender model, and the frames between them were made from those paintings
// (art/enemies/blender/inbetween.py in project files).
export const PULL = 28;                     // frames in the move
export const HAUL = { key: 'foe_lapsed_haul', file: 'lapsed_haul.webp', w: 324, h: 308, tall: 139.4, ox: 0.333, oy: 0.937 };

// Where the rope leaves the picture and where his chest light sits, across and down, 0 to 1.
export const ROPE_END = [ [ 0.972, 0.535 ], [ 0.972, 0.535 ], [ 0.972, 0.534 ], [ 0.969, 0.534 ], [ 0.963, 0.533 ], [ 0.954, 0.532 ], [ 0.944, 0.531 ], [ 0.932, 0.529 ], [ 0.918, 0.528 ], [ 0.902, 0.526 ], [ 0.885, 0.523 ], [ 0.868, 0.521 ], [ 0.850, 0.519 ], [ 0.831, 0.516 ], [ 0.811, 0.514 ], [ 0.792, 0.511 ], [ 0.773, 0.509 ], [ 0.754, 0.507 ], [ 0.737, 0.504 ], [ 0.720, 0.502 ], [ 0.704, 0.500 ], [ 0.689, 0.498 ], [ 0.676, 0.496 ], [ 0.665, 0.495 ], [ 0.656, 0.494 ], [ 0.649, 0.493 ], [ 0.645, 0.492 ], [ 0.643, 0.492 ] ];
export const CHEST = [ [ 0.496, 0.414 ], [ 0.495, 0.414 ], [ 0.492, 0.414 ], [ 0.486, 0.412 ], [ 0.479, 0.409 ], [ 0.470, 0.406 ], [ 0.459, 0.402 ], [ 0.447, 0.397 ], [ 0.433, 0.392 ], [ 0.418, 0.387 ], [ 0.402, 0.382 ], [ 0.385, 0.377 ], [ 0.368, 0.372 ], [ 0.350, 0.367 ], [ 0.332, 0.363 ], [ 0.314, 0.359 ], [ 0.297, 0.356 ], [ 0.281, 0.354 ], [ 0.266, 0.352 ], [ 0.252, 0.350 ], [ 0.240, 0.349 ], [ 0.230, 0.348 ], [ 0.222, 0.347 ], [ 0.217, 0.346 ], [ 0.214, 0.345 ], [ 0.213, 0.344 ], [ 0.213, 0.342 ], [ 0.213, 0.341 ] ];

// The bell is a weight on chains and his rope never changes length, so the bell moves him. At the far end
// of its swing the rope is tight and his arms are out. He throws his weight back as it turns and starts
// toward him. Once it comes on by itself the rope goes slack and he straightens up, then he leans back
// again, ready, and it drags his arms out as it leaves.
export const SWING = 2 * Math.PI / 0.6;     // seconds from the far end back to the far end
export const TILT = 0.11;                   // how far the bell leans at either end, in radians
const REST = 0.55;                          // how upright he stands with a slack rope
const ARM = (ROPE_END[0][0] - ROPE_END[PULL - 1][0]) * HAUL.w * HAUL.tall / HAUL.h;     // how far his hands travel

const ease = (k) => { const x = Math.max(0, Math.min(1, k)); return x * x * (3 - 2 * x); };

// How far into its swing the bell is for a man on that side: 1 has the bell to his right, -1 to his left.
export function swingTime (bellT, side)
{
    return (((bellT * 0.6 - side * Math.PI / 2) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)) / 0.6;
}

// How far he has hauled the rope in, 0 to 1. reach: how far the rope's far end moves each way.
export function haul (s, reach)
{
    const near = Math.min(s, SWING - s);
    const k = reach * (1 - Math.cos(near * 0.6)) / ARM;             // what a tight rope gives him
    const taut = k < 0.6 ? k : 1 - 0.4 * Math.exp((0.6 - k) / 0.4);
    const upright = ease((s - 2.1) / 1.9) * (1 - ease((s - 6.2) / 2));
    return taut - (1 - REST) * upright + 0.02 * upright * Math.sin(s * 2.2);
}

// The frame whose hands have come in that far.
export function haulFrame (h)
{
    const x = ROPE_END[0][0] + (ROPE_END[PULL - 1][0] - ROPE_END[0][0]) * h;
    let best = 0;
    for (let i = 1; i < PULL; i++) { if (Math.abs(ROPE_END[i][0] - x) < Math.abs(ROPE_END[best][0] - x)) { best = i; } }
    return best;
}

// How low a rope of that length hangs between two points that far apart. He takes in some of the slack.
export function sag (length, apart)
{
    return Math.min(44, 0.3 * apart, 0.6 * Math.sqrt(0.375 * apart * Math.max(0, length - apart)));
}
