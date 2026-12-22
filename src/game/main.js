import Phaser from 'phaser';
import { W, H } from '../sim/data.js';
import { MapScene, ChoiceScene } from './screens.js';
import { SplashScene, TitleScene, NewRunScene, SavesScene, OptionsScene, CreditsScene, FarewellScene } from './menus.js';
import { FightScene } from './FightScene.js';
import { RES } from './res.js';
import { loadFonts } from './fonts.js';

// Phaser draws text onto a canvas, so the web fonts must be loaded before the first scene.
await loadFonts();

const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: Math.round(W * RES),
    height: Math.round(H * RES),
    backgroundColor: '#0d0e11',
    input: { gamepad: true, activePointers: 4 },
    // The game makes its own sound (audio.js and the music player), so Phaser's sound manager
    // stays off. Left on, it opens a second AudioContext that runs alongside ours, and two
    // live audio streams at once can crackle on Android.
    audio: { noAudio: true },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, fullscreenTarget: 'wrap' },
    scene: [ SplashScene, TitleScene, NewRunScene, SavesScene, OptionsScene, CreditsScene, FarewellScene, MapScene, ChoiceScene, FightScene ]
});

// The touch layout follows the input in use: a tap turns it on, moving a real mouse turns it
// off again (a laptop with a touch screen can use both).
window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { game.registry.set('touch', true); } }, { passive: true });
window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) { game.registry.set('touch', false); } }, { passive: true });
// The music starts once the effects have an unlocked audio context, whichever input did it.
game.events.on('step', () => { const m = game.registry.get('music'); if (m) { m.tick(); } });
window.__game = game;
document.getElementById('boot')?.remove();
