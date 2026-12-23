import Phaser from 'phaser';
import { W, H } from '../sim/data.js';
import { MapScene, ChoiceScene } from './screens.js';
import { SplashScene, TitleScene, NewRunScene, SavesScene, OptionsScene, CreditsScene, FarewellScene } from './menus.js';
import { FightScene } from './FightScene.js';
import { RES } from './res.js';
import { START } from './room.js';
import { practiceRun } from '../sim/practice.js';
import { loadFonts } from './fonts.js';

// Phaser draws text onto a canvas, so the web fonts must be loaded before the first scene.
await loadFonts();

const scenes = [ SplashScene, TitleScene, NewRunScene, SavesScene, OptionsScene, CreditsScene, FarewellScene, MapScene, ChoiceScene, FightScene ];
// Phaser opens the first scene in the list. A playtest link goes straight to its fight.
if (START) { scenes.unshift(scenes.pop()); }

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
    callbacks: { preBoot: (g) => { if (START) { g.registry.set('run', practiceRun(START)); } } },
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
