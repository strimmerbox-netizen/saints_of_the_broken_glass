import Phaser from 'phaser';
import { W, H } from '../sim/data.js';
import { MapScene, ChoiceScene } from './screens.js';
import { SplashScene, TitleScene, NewRunScene, SavesScene, OptionsScene, CreditsScene, FarewellScene } from './menus.js';
import { WorkshopScene, TALK_PREVIEW } from './workshop.js';
import { FightScene } from './FightScene.js';
import { RES } from './res.js';
import { START, BEND, MIRRORS, STEADY, FINER, PUSH, TEST_LENS } from './room.js';
import { practiceRun } from '../sim/practice.js';
import { loadFonts } from './fonts.js';
import { claimTester, startTracking, track } from '../track/track.js';
import { loadSettings } from './settings.js';

// Only for someone who came in through a tester link. The switches go on every record.
if (claimTester())
{
    startTracking({ version: __VERSION__, build: __BUILD__, switch_bend: BEND || 'default', switch_mirrors: MIRRORS || 'default', switch_steady: STEADY ? 'default' : 'off', switch_fine: FINER ? 'default' : 'off', switch_push: PUSH ? 'on' : 'default', switch_lens: TEST_LENS || 'default' });
    const s = loadSettings();
    track('session_started', { start: START || 'title', browser: navigator.userAgent, screen: `${screen.width}x${screen.height}`, pixel_ratio: devicePixelRatio, touch_screen: navigator.maxTouchPoints > 0, aim_help: s.assist, beam_stays_on: s.beamToggle, touch_side: s.touchSide, sound: s.volAll });
}

// Phaser draws text onto a canvas, so the web fonts must be loaded before the first scene.
await loadFonts();

const scenes = [ SplashScene, TitleScene, WorkshopScene, NewRunScene, SavesScene, OptionsScene, CreditsScene, FarewellScene, MapScene, ChoiceScene, FightScene ];
// Phaser opens the first scene in the list. A playtest link goes straight to its fight.
if (START) { scenes.unshift(scenes.pop()); }
else if (TALK_PREVIEW) { scenes.unshift(...scenes.splice(scenes.indexOf(WorkshopScene), 1)); }

const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: Math.round(W * RES),
    height: Math.round(H * RES),
    backgroundColor: '#0d0e11',
    input: { gamepad: true, activePointers: 4 },
    // The game makes its own sound (sfx.js and the music player), so Phaser's sound manager
    // stays off. Left on, it opens a second AudioContext that runs alongside ours, and two
    // live audio streams at once can crackle on Android.
    audio: { noAudio: true },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, fullscreenTarget: 'wrap' },
    callbacks: { preBoot: (g) => { if (START) { g.registry.set('run', practiceRun(START, TEST_LENS || 'clear')); } } },
    scene: scenes
});

// The touch layout follows the input in use: a tap turns it on, moving a real mouse turns it
// off again (a laptop with a touch screen can use both).
window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { game.registry.set('touch', true); } }, { passive: true });
window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) { game.registry.set('touch', false); } }, { passive: true });
// The music starts once the effects are unlocked, whichever input did it.
game.events.on('step', (time, delta) =>
{
    const m = game.registry.get('music'); if (m) { m.tick(); }
    const s = game.registry.get('sfx'); if (s) { s.tick(delta / 1000); }
});
window.__game = game;
document.getElementById('boot')?.remove();
