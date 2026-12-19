import Phaser from 'phaser';
import { W, H } from '../sim/data.js';
import { MapScene, ChoiceScene } from './screens.js';
import { SplashScene, TitleScene, NewRunScene, SavesScene, OptionsScene, CreditsScene } from './menus.js';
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
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, fullscreenTarget: 'wrap' },
    scene: [ SplashScene, TitleScene, NewRunScene, SavesScene, OptionsScene, CreditsScene, MapScene, ChoiceScene, FightScene ]
});

// Touch devices get the touch layout from the first tap on any screen.
window.addEventListener('touchstart', () => game.registry.set('touch', true), { once: true, passive: true });
window.__game = game;
