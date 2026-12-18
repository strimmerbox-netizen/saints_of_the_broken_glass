// Seeded random generator (mulberry32). Game logic never uses Math.random,
// so a seed plus recorded inputs can replay a fight exactly.
export function makeRng (seed)
{
    let a = seed >>> 0;

    const next = () =>
    {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    return {
        next,
        range: (min, max) => min + next() * (max - min),
        int: (min, max) => Math.floor(min + next() * (max - min + 1)),
        pick: (arr) => arr[Math.floor(next() * arr.length)]
    };
}
