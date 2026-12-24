// The Leadworks between runs: Grisaille says a few lines while she puts Carré back together.
// She stands at her bench on the right and he stands on the left. Whoever isn't speaking or
// doing something goes dark.
// Opens on the way into a new run and goes straight on to the tool pick if she has nothing to say.
import { W, H } from '../sim/data.js';
import * as R from '../sim/run.js';
import { TALKS, nextTalk, talkDone, lineText } from '../sim/talks.js';
import { MenuScreen, roseBackdrop, hint } from './menus.js';
import { glassPane, sfxOf, musicOf, FONT, TITLE_FONT, INK } from './ui.js';
import { fitScene } from './res.js';

// ?talk=all reads every talk in a row, then opens the title. Nothing is saved.
export const TALK_PREVIEW = new URLSearchParams(location.search).get('talk') === 'all';

// Low and wide, across the front of whoever is standing there.
const BOX = { x: 110, y: 524, w: 1060, h: 158 };
const BENCH_H = 690;                 // her picture's height; she faces Carré's side, and the bench fades out toward him
const CARRE = { x: -10, y: H + 15, h: 700 };   // his cape and hands run off the bottom left
const DARK = 0x5c5c66, FADE = 220;   // tint of whoever is waiting, and how long the change takes (ms)
const MARKS = { x: 60, y: 60, h: 44, gap: 13, max: 60 };

export class WorkshopScene extends MenuScreen
{
    constructor () { super('Workshop'); }

    preload ()
    {
        super.preload();
        for (const n of [ 'grisaille', 'carre' ]) { if (!this.textures.exists(`portrait_${n}`)) { this.load.image(`portrait_${n}`, `art/portrait_${n}.webp`); } }
    }

    create ()
    {
        this.held = {};
        this.readyAt = performance.now() + 300;   // the tap that opened this screen doesn't skip a line
        this.meta = R.meta();
        if (TALK_PREVIEW) { this.meta = { ...R.emptyMeta(), deaths: 1, saints: { aurel: true, cendre: true } }; }
        this.queue = TALK_PREVIEW ? [ 'start', 'death', 'windows', 'carillon' ].map(id => TALKS.find(t => t.id === id)) : [ nextTalk(this.meta) ].filter(Boolean);
        if (!this.queue.length) { this.scene.start('NewRun'); return; }
        fitScene(this);
        roseBackdrop(this, 0.86);
        musicOf(this).want('menu');
        this.markG = this.add.graphics();
        const her = this.add.image(W, H, 'portrait_grisaille').setOrigin(1, 1);
        her.setScale(BENCH_H / her.height);
        const him = this.add.image(CARRE.x, CARRE.y, 'portrait_carre').setOrigin(0, 1);
        him.setScale(CARRE.h / him.height);
        this.people = [ { pic: her, dark: 0 }, { pic: him, dark: 1 } ];
        for (const p of this.people) { this.shade(p); }
        glassPane(this.add.graphics(), BOX.x, BOX.y, BOX.w, BOX.h);
        this.nameT = this.add.text(BOX.x + 32, BOX.y + 8, 'Grisaille', { fontFamily: TITLE_FONT, fontSize: '34px', color: '#dfe2e8' }).setShadow(0, 3, '#000000', 8, false, true);
        this.lineT = this.add.text(BOX.x + 32, BOX.y + 54, '', { fontFamily: FONT, fontSize: '30px', color: INK, lineSpacing: 4, wordWrap: { width: BOX.w - 64 } });
        this.hintT = hint(this, '');
        this.input.on('pointerup', () => this.next());
        this.input.keyboard.on('keydown', (e) =>
        {
            if (e.repeat) { return; }
            if (e.key === 'Escape') { this.back(); }
            else if (e.key === 'Enter' || e.key === ' ') { this.next(); }
        });
        this.begin();
    }

    begin ()
    {
        this.talk = this.queue.shift();
        if (TALK_PREVIEW) { this.meta.deaths = this.talk.id === 'start' ? 0 : 1; }
        this.at = -1;
        // The newest mark waits until she scratches it.
        const fresh = this.talk.lines.some(l => l.mark);
        this.drawMarks(this.meta.deaths - (fresh ? 1 : 0));
        this.show();
    }

    show ()
    {
        this.at += 1;
        const pads = this.input.gamepad;
        this.hintT.setText(this.registry.get('touch') ? 'Tap to continue' : pads && pads.total > 0 ? 'A to continue' : 'Enter or click to continue');
        const l = this.talk.lines[this.at];
        this.nameT.setVisible(!l.do);
        this.lineT.setText(lineText(l, this.meta)).setFontStyle(l.do ? 'italic' : '').setColor(l.do ? '#c9ced8' : INK).setAlpha(0);
        this.tweens.add({ targets: this.lineT, alpha: 1, duration: 180 });
        this.turnTo(this.people[l.carre ? 1 : 0]);
        if (l.mark) { this.drawMarks(this.meta.deaths); sfxOf(this).play('hitStone'); }
    }

    // Light one of them and darken the other.
    turnTo (who)
    {
        this.tweens.killTweensOf(this.people);
        for (const p of this.people)
        {
            const draw = () => this.shade(p);
            this.tweens.add({ targets: p, dark: p === who ? 0 : 1, duration: FADE, onUpdate: draw, onComplete: draw });
        }
    }

    shade (p)
    {
        const mix = shift => Math.round(255 + (((DARK >> shift) & 255) - 255) * p.dark) << shift;
        p.pic.setTint(mix(16) | mix(8) | mix(0));
    }

    // One scratch for every time Carré has been rebuilt, in fives.
    drawMarks (n)
    {
        const g = this.markG.clear();
        g.lineStyle(3, 0xb9bdc6, 0.75);
        for (let i = 0; i < Math.min(n, MARKS.max); i++)
        {
            const five = Math.floor(i / 5), k = i % 5;
            const x = MARKS.x + five * (MARKS.gap * 4 + 18);
            if (k < 4) { g.lineBetween(x + k * MARKS.gap + 2, MARKS.y, x + k * MARKS.gap - 1, MARKS.y + MARKS.h); }
            else { g.lineBetween(x - 8, MARKS.y + MARKS.h * 0.75, x + 3 * MARKS.gap + 9, MARKS.y + MARKS.h * 0.25); }
        }
    }

    next ()
    {
        if (performance.now() < this.readyAt) { return; }
        this.readyAt = performance.now() + 200;
        sfxOf(this).unlock();
        sfxOf(this).play('move');
        if (this.at + 1 < this.talk.lines.length) { this.show(); return; }
        if (!TALK_PREVIEW) { R.updateMeta(m => talkDone(m, this.talk.id)); }
        if (this.queue.length) { this.begin(); return; }
        this.scene.start(TALK_PREVIEW ? 'Title' : 'NewRun');
    }

    // Leaving early keeps the talk for next time.
    back () { this.scene.start('Title'); }

    update ()
    {
        const gp = this.input.gamepad, pad = gp && gp.total > 0 ? gp.getPad(0) : null;
        if (!pad) { return; }
        const a = !!(pad.buttons[0] && pad.buttons[0].pressed), b = !!(pad.buttons[1] && pad.buttons[1].pressed);
        if (a && !this.held.a) { this.next(); }
        else if (b && !this.held.b) { this.back(); }
        this.held = { a, b };
    }
}
