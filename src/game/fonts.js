// Game fonts, all under the SIL Open Font License (free to use and ship in a commercial game).
import '@fontsource/grenze-gotisch/600.css';
import '@fontsource/alegreya/400.css';
import '@fontsource/alegreya/400-italic.css';
import '@fontsource/alegreya/700.css';
import '@fontsource/alegreya-sc/400.css';
import '@fontsource/alegreya-sc/700.css';

// Wait for the faces (2 s at most, so a slow network never blocks the game).
export async function loadFonts ()
{
    const faces = [ '600 20px "Grenze Gotisch"', '20px Alegreya', 'italic 20px Alegreya', 'bold 20px Alegreya', '20px "Alegreya SC"', 'bold 20px "Alegreya SC"' ];
    const all = Promise.all(faces.map(f => document.fonts.load(f))).catch(() => {});
    await Promise.race([ all, new Promise(r => setTimeout(r, 2000)) ]);
}
