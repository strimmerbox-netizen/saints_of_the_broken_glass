// What waits at each stop of a map. Every map is dealt from a small deck instead of rolling each
// stop on its own, so no run comes out without a rest or with four elites. The deck counts what a
// map holds; every other stop is a fight.
export const DECKS = [
    { share: 2, elite: 2, event: 3, shop: 2, rest: 2 },
    { share: 1, elite: 3, event: 3, shop: 2, rest: 2 },
    { share: 1, elite: 1, event: 4, shop: 2, rest: 3 }
];
const FIRST_STOP = 3;                         // shops, rests and elites start at the fourth stop, when there is something to spend
const NEVER_TWICE = [ 'elite', 'shop', 'rest' ];
const SAFE = [ 'rest', 'shop' ];

// rows: each stop's links, row by row, without the boss. Gives back the kind of every stop.
//   the first row and the last stop before the boss are fights
//   a row never holds the same special stop twice, and every row before the last two holds a fight
//   the middle of the row before the last fight, which every path can reach, is a rest or a shop.
//   Everything in that row differs, and the row before it holds neither, so safety costs something
//   an elite, shop or rest never follows one of its own kind
//   no path holds more than maxEvents events
//   from any first door you can reach a shop, a rest and an elite, or get past every elite
export function dealKinds (rows, rng, maxEvents)
{
    const tried = [ ...DECKS ];
    while (tried.length)
    {
        const deck = tried.splice(pickShare(tried, rng), 1)[0];
        const kinds = dealDeck(rows, deck, rng, maxEvents);
        if (kinds) { return kinds; }
    }
    throw new Error('No deck fits this route');   // tests/map.test.js deals every deck on every route
}

export function dealDeck (rows, deck, rng, maxEvents)
{
    const last = rows.length - 1;
    const left = { elite: deck.elite, event: deck.event, shop: deck.shop, rest: deck.rest };
    const kinds = rows.map(row => row.map(() => 'fight'));
    const cards = Object.keys(left);
    // The most special stops the rows from r on can still hold: all but one in most rows.
    const space = rows.map((_, r) => rows.slice(Math.max(r, 1), last).reduce((n, row, i) => n + row.length - (Math.max(r, 1) + i === last - 1 ? 0 : 1), 0));

    const place = (r, events) =>
    {
        if (r === last) { return cards.every(c => !left[c]) && fair(rows, kinds); }
        if (cards.reduce((n, c) => n + left[c], 0) > space[r]) { return false; }
        for (const next of shuffle(rowsOf(r), rng))
        {
            if (!cards.every(c => next.filter(k => k === c).length <= left[c])) { continue; }
            const parents = next.map((_, i) => rows[r - 1].map((links, j) => links.includes(i) ? j : -1).filter(j => j >= 0));
            if (next.some((k, i) => NEVER_TWICE.includes(k) && parents[i].some(j => kinds[r - 1][j] === k))) { continue; }
            const met = next.map((k, i) => Math.max(...parents[i].map(j => events[j])) + (k === 'event' ? 1 : 0));
            if (met.some(n => n > maxEvents)) { continue; }
            kinds[r] = next;
            next.forEach(k => { if (k !== 'fight') { left[k]--; } });
            if (place(r + 1, met)) { return true; }
            next.forEach(k => { if (k !== 'fight') { left[k]++; } });
        }
        return false;
    };

    const rowsOf = (r) =>
    {
        const stop = r === last - 1;
        let out = [ [] ];
        for (let i = 0; i < rows[r].length; i++)
        {
            const middle = stop && i === Math.floor(rows[r].length / 2);
            out = out.flatMap(row => [ 'fight', ...cards ].filter(k =>
                (middle ? SAFE.includes(k) : true)
                && !(NEVER_TWICE.includes(k) && r < FIRST_STOP)
                && !(SAFE.includes(k) && r === last - 2)
                && !(row.includes(k) && (stop || k !== 'fight'))).map(k => [ ...row, k ]));
        }
        return out.filter(row => stop || row.includes('fight'));
    };

    return place(1, rows[0].map(() => 0)) ? kinds : null;
}

// From each first door: everything can be reached, and some path meets no elite.
function fair (rows, kinds)
{
    return rows[0].every((_, start) =>
    {
        const seen = new Set();
        let at = [ start ];
        let calm = [ start ];
        for (let r = 0; r < rows.length; r++)
        {
            at.forEach(i => seen.add(kinds[r][i]));
            calm = calm.filter(i => kinds[r][i] !== 'elite');
            if (r < rows.length - 1)
            {
                at = [ ...new Set(at.flatMap(i => rows[r][i])) ];
                calm = [ ...new Set(calm.flatMap(i => rows[r][i])) ];
            }
        }
        return calm.length > 0 && NEVER_TWICE.every(k => seen.has(k));
    });
}

// Which painted room each fight is in. Two doors in a row never open on the same room, as long as
// there are enough rooms, and a fight repeats the room before it as rarely as the links allow.
export function dealRooms (rows, kinds, rooms, rng)
{
    const out = rows.map(row => row.map(() => null));
    rows.forEach((row, r) =>
    {
        const fights = row.map((_, i) => i).filter(i => kinds[r][i] === 'fight' || kinds[r][i] === 'elite');
        const before = i => r ? rows[r - 1].map((links, j) => links.includes(i) ? out[r - 1][j] : null) : [];
        let best = Infinity;
        for (const order of shuffle(orders(rooms, fights.length), rng))
        {
            const again = fights.reduce((n, i, k) => n + before(i).filter(room => room === order[k]).length, 0);
            if (again < best) { best = again; fights.forEach((i, k) => { out[r][i] = order[k]; }); }
        }
    });
    return out;
}

// Which fights have an idea of their own (FIGHT_IDEAS): at most one of each kind in a row, and never one
// that a path into it has just met. Elites keep their own fights.
export function dealIdeas (rows, kinds, ideas, rng)
{
    const out = rows.map(row => row.map(() => null));
    rows.forEach((row, r) =>
    {
        for (const id of shuffle(Object.keys(ideas), rng))
        {
            if (r + 1 < ideas[id].from || r + 1 > ideas[id].to || rng.next() * 10 >= ideas[id].often) { continue; }
            const open = row.map((_, i) => i).filter(i => kinds[r][i] === 'fight' && !out[r][i]
                && !(r && rows[r - 1].some((links, j) => links.includes(i) && out[r - 1][j] === id)));
            if (open.length) { out[r][rng.pick(open)] = id; }
        }
    });
    return out;
}

// Every way to give n fights rooms, all different while the rooms last.
function orders (rooms, n)
{
    if (!n) { return [ [] ]; }
    return orders(rooms, n - 1).flatMap(o => rooms.filter(room => o.length >= rooms.length || !o.includes(room)).map(room => [ ...o, room ]));
}

function shuffle (list, rng)
{
    for (let i = list.length - 1; i > 0; i--) { const j = rng.int(0, i); [ list[i], list[j] ] = [ list[j], list[i] ]; }
    return list;
}

function pickShare (decks, rng)
{
    let roll = rng.next() * decks.reduce((n, d) => n + d.share, 0);
    const i = decks.findIndex(d => (roll -= d.share) < 0);
    return i < 0 ? decks.length - 1 : i;
}
