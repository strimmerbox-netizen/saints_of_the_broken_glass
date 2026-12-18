import Phaser from 'phaser';
import { ArenaScene } from './ArenaScene.js';
import { TUNING } from '../tuning.js';

const params = new URLSearchParams(window.location.search);
const mode = params.get('mode') === 'auto' ? 'auto' : 'light';

document.querySelectorAll('[data-mode]').forEach(a =>
{
    a.classList.toggle('active', a.dataset.mode === mode);
});

const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: TUNING.arena.width,
    height: TUNING.arena.height,
    backgroundColor: '#0d0e11',
    input: { gamepad: true, activePointers: 4 },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: []
});

game.scene.add('Arena', ArenaScene, true, { mode });
window.__game = game;
