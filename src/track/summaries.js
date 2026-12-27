// What each record says, worked out from the run and the fight. No browser code here, so tests can read it.

import { shotSummary } from '../sim/shutter.js';
import { sweepSummary } from '../sim/lighthouse.js';
import { plantSummary } from '../sim/standing.js';

const round = (o) => Object.fromEntries(Object.entries(o || {}).filter(([ , v ]) => v).map(([ k, v ]) => [ k, Math.round(v) ]));

// Where the player is in a run and what they carry.
export function runState (run)
{
    return {
        run: run.practice ? 'practice' : (run.seed >>> 0).toString(36), practice: !!run.practice, depth: run.row + 1,
        clock: Math.round(run.clock), integrity: Math.round(run.integrity), max_integrity: run.maxIntegrity, jewels: run.jewels,
        tool: run.tool, lens: run.lens || 'clear', panes: [ ...run.panes ], roundels: { ...run.roundels }, tempers: [ ...run.tempers ]
    };
}

// result: 'cleared', 'shattered', 'quit' or 'gave up'.
export function fightRecord (run, fight, result, extra = {})
{
    const s = fight.stats, c = fight.tally, dealt = c.dealt || 0;
    const share = (v) => dealt ? Math.round(100 * v / dealt) : 0;
    return {
        ...runState(run), result, kind: fight.kind, room: fight.arenaId, idea: fight.opts.idea || null, seconds: Math.round(fight.time * 10) / 10,
        integrity_end: Math.max(0, Math.round(fight.player.integrity)), damage_taken: Math.round(s.damageTaken), hits_taken: s.hitsTaken,
        hurt_by: round(s.hurtBy), last_hit_by: s.lastHitBy, damage_by: round(s.damageBy), kills: s.kills, dashes: s.dashes, flares: s.flares,
        beam_seconds: Math.round(c.time), beam_bent_pct: share(c.bent), beam_mirrored_pct: share(c.mirrored), mirrors: fight.mirrors.length,
        seconds_without_light: Math.round(s.emptyTime), ...(fight.shotLog && fight.shotLog.length ? { shots: shotSummary(fight.shotLog) } : {}), ...(fight.plants && fight.plants.n ? { plants: plantSummary(fight.plants) } : {}), ...(fight.sweepLog && fight.sweepLog.length ? { sweeps: sweepSummary(fight.sweepLog) } : {}), ...extra
    };
}

export function runRecord (run)
{
    const s = run.stats;
    return {
        ...runState(run), result: run.result, killed_by: run.result === 'won' ? null : run.lastHitBy || null,
        fights: s.fights, kills: s.kills, fight_seconds: Math.round(s.fightTime), damage_taken: Math.round(s.damageTaken), damage_by: round(s.damageBy), picks: [ ...s.picks ]
    };
}

// How smoothly a fight ran, from the real time between frames.
export class FrameLog
{
    constructor () { this.n = 0; this.sum = 0; this.slow = 0; this.worst = 0; this.last = null; }

    // Call with null while paused, so the pause isn't counted as one long frame.
    tick (now)
    {
        if (now !== null && this.last !== null)
        {
            const ms = now - this.last;
            this.n++; this.sum += ms; this.worst = Math.max(this.worst, ms);
            if (ms > 34) { this.slow++; }
        }
        this.last = now;
    }

    summary () { return { fps: this.sum ? Math.round(1000 * this.n / this.sum) : null, slow_frames_pct: this.n ? Math.round(1000 * this.slow / this.n) / 10 : null, worst_frame_ms: Math.round(this.worst) }; }
}
