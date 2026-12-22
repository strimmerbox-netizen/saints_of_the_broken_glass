// The Screen shake option only works if every shake goes through FightScene.shake.
import { it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

it('sends every camera shake through the Screen shake option', () =>
{
    const dir = new URL('../src/game/', import.meta.url);
    const direct = [];
    for (const name of readdirSync(dir).filter(n => n.endsWith('.js')))
    {
        readFileSync(new URL(name, dir), 'utf8').split('\n').forEach((line, i) => { if (/(cameras\.main|cam\w*)\.shake\s*\(/.test(line)) { direct.push(`${name}:${i + 1} ${line.trim()}`); } });
    }
    // The one allowed call is inside FightScene.shake, behind the option.
    expect(direct).toHaveLength(1);
    expect(direct[0]).toMatch(/^FightScene\.js:\d+ if \(this\.settings\.shake\)/);
});
