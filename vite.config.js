import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
    base: './',
    build: {
        outDir: 'dist',
        chunkSizeWarningLimit: 2000,
        rollupOptions: { output: { manualChunks: (id) => id.includes('node_modules/phaser') ? 'phaser' : undefined }, input: { main: resolve(import.meta.dirname, 'index.html'), feel: resolve(import.meta.dirname, 'feel.html') } }
    }
});
