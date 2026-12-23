import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

// The version shown on the title screen: package.json's version, plus the commit it was built from.
const VERSION = JSON.parse(readFileSync(new URL('./package.json', import.meta.url))).version;
let BUILD = 'dev';
try { BUILD = execSync('git rev-parse --short HEAD').toString().trim(); } catch (e) { /* not a git checkout */ }

export default defineConfig({
    base: './',
    define: { __VERSION__: JSON.stringify(VERSION), __BUILD__: JSON.stringify(BUILD) },
    build: {
        outDir: 'dist',
        chunkSizeWarningLimit: 2000,
        rollupOptions: { output: { manualChunks: (id) => id.includes('node_modules/phaser') ? 'phaser' : undefined }, input: { main: resolve(import.meta.dirname, 'index.html'), feel: resolve(import.meta.dirname, 'feel.html'), playtest: resolve(import.meta.dirname, 'playtest.html'), audiotest: resolve(import.meta.dirname, 'audiotest.html'), invite: resolve(import.meta.dirname, 'invite.html') } }
    },
    // Some tests play whole fights, which takes a busy build machine several times longer than a laptop.
    test: { testTimeout: 30000 }
});
