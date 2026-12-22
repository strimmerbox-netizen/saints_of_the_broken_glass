// One draw order for everything standing on the floor: lower on screen draws in front.
// Carre, enemies, tools and the painted cut-outs (pillars, heaps, pews) all take their depth
// from the floor y of their footprint, so an enemy behind a pillar is hidden by it as well,
// not only Carre.
export const FLOOR_LO = 2.6;
export const FLOOR_HI = 3.3;

export function depthAt (y, h)
{
    return FLOOR_LO + (FLOOR_HI - FLOOR_LO) * Math.max(0, Math.min(1, y / h));
}
