// Grisaille's talks in the Leadworks, and when each one plays.
//
// A return is a run that ended, won or lost. Each return plays at most one talk, on the way to
// the tool pick, and a talk plays once per save. When several are ready the first in this list
// goes, so a win or a death is talked about while it is fresh and quieter talks wait.
//   ready  (meta) => true when the talk makes sense for this save
//   lines  { say } is Grisaille speaking, { do } is what happens in the room,
//          carre: he is the one doing it, so he is the one lit
//          met: the line needs that saint met, unmet: the line to use if they haven't been
export const TALKS = [
    {
        id: 'start',
        ready: () => true,
        lines: [
            { say: 'Up you get. Mind the left knee, the lead\'s still soft.' },
            { say: 'Every window in the place has gone dark, and I can\'t leave the kiln. Anything out there that still glows, bring it back.' }
        ]
    },
    {
        id: 'carillon',
        ready: m => m.ended === 'won',
        lines: [
            { say: 'Cendre says they\'ve stopped. Sit down a minute.', met: 'cendre', unmet: 'The bells have stopped. Sit down a minute.' },
            { say: 'That was lantern light in there. I made that lantern. I was hoping it\'d be somebody else\'s.' },
            { say: 'Vesper. The bishop. He did the lamps when he was little. Couldn\'t reach the top ones.' }
        ]
    },
    {
        id: 'death',
        ready: m => m.ended === 'shattered',
        lines: [
            { say: 'Found your foot behind the font. No idea how.' },
            { do: 'She scratches a mark on the wall.', mark: true },
            { say: 'That\'s one.' }
        ]
    },
    {
        id: 'windows',
        ready: m => m.deaths + m.wins > 0 && !!m.saints.aurel,
        lines: [
            { do: 'Carré stops in front of a finished window.', carre: true },
            { say: 'That\'s Aurel. He wanted the nose smaller.' },
            { do: 'He looks down at his own clear glass.', carre: true },
            { say: 'Yours? I left yours plain. Pass me the pliers.' }
        ]
    }
];

const returns = m => m.deaths + m.wins;

// The talk waiting for this save, or null.
export function nextTalk (meta)
{
    if (meta.talkAt === returns(meta)) { return null; }
    return TALKS.find(t => !meta.talks[t.id] && t.ready(meta)) || null;
}

// Call when a talk has been read to the end.
export function talkDone (meta, id)
{
    meta.talks[id] = true;
    meta.talkAt = returns(meta);
}

// What a line says in this save.
export function lineText (line, meta)
{
    if (line.do) { return line.do; }
    return line.met && !meta.saints[line.met] ? line.unmet : line.say;
}
