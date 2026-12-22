// Store new expected results for tests/replay.test.js: npm run replay:record
// Add `-- --inputs` to record the inputs again too. That is rarely right: keeping the old
// inputs is what makes before and after comparable.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { FIGHTS, RUNS, recordInputs, replay, botFight, botRun } from '../tests/replay.js';

const at = (name) => new URL(`../tests/fixtures/${name}`, import.meta.url);
const read = (name) => existsSync(at(name)) ? JSON.parse(readFileSync(at(name))) : null;
const write = (name, data) => writeFileSync(at(name), JSON.stringify(data, null, 1) + '\n');

let inputs = read('replay-inputs.json');
if (!inputs || process.argv.includes('--inputs'))
{
    inputs = Object.fromEntries(FIGHTS.map(s => [ s.name, recordInputs(s) ]));
    write('replay-inputs.json', inputs);
}
const old = read('replay-results.json');
const next = {
    recorded: Object.fromEntries(FIGHTS.map(s => [ s.name, replay(s, inputs[s.name]) ])),
    bot: Object.fromEntries(FIGHTS.map(s => [ s.name, botFight(s) ])),
    runs: Object.fromEntries(RUNS.map(r => [ r.join(' '), botRun(r) ]))
};
write('replay-results.json', next);
for (const part of Object.keys(next))
{
    const names = Object.keys(next[part]);
    const changed = old ? names.filter(n => JSON.stringify(old[part]?.[n]) !== JSON.stringify(next[part][n])) : names;
    console.log(`${part}: ${changed.length} of ${names.length} changed${changed.length ? ': ' + changed.join(', ') : ''}`);
}
