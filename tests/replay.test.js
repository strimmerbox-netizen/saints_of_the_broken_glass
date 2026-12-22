// Seeded replay. If one of these fails and you did not mean to change how fights play out,
// something in the sim changed by accident. If you did mean to, run `npm run replay:record`
// and say in the pull request which fights changed and why.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { FIGHTS, RUNS, replay, botFight, botRun } from './replay.js';

const load = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const inputs = load('replay-inputs.json');
const expected = load('replay-results.json');

describe('seeded replay', () =>
{
    for (const spec of FIGHTS)
    {
        it(`replays recorded inputs: ${spec.name}`, () => { expect(replay(spec, inputs[spec.name])).toEqual(expected.recorded[spec.name]); });
        it(`plays the nearest bot the same way: ${spec.name}`, () => { expect(botFight(spec)).toEqual(expected.bot[spec.name]); });
    }
    for (const run of RUNS)
    {
        it(`plays a whole bot run the same way: ${run.join(' ')}`, () => { expect(botRun(run)).toEqual(expected.runs[run.join(' ')]); }, 60000);
    }
});
