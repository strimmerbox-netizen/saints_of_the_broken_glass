// Render resolution. The game is laid out in 1280 x 720 units but drawn RES times
// larger, so on a big or high-DPI screen the browser scales the canvas down (sharp)
// instead of stretching a small one up (blurry). ?res=1 goes back to the old size.
const q = Number(new URLSearchParams(location.search).get('res'));
export const RES = q >= 1 && q <= 2 ? q : 1.5;

// Call first in each scene's create(): its camera draws the 1280 x 720 layout at RES,
// and every Text is rasterized at RES so it stays crisp.
export function fitScene (scene)
{
    scene.cameras.main.setOrigin(0, 0).setZoom(RES);
    scene.sys.events.on('addedtoscene', (go) => { if (go.type === 'Text' && go.setResolution) { go.setResolution(RES); } });
}

// A pointer's position in layout units (pointer.x is in canvas pixels).
export function px (p) { return p.x / RES; }
export function py (p) { return p.y / RES; }

// A thin amber bar while a scene's art downloads, so a slow phone connection shows
// progress instead of a black screen. Call at the top of preload().
export function loadBar (scene)
{
    const w = 1280; const h = 720;
    const g = scene.add.graphics().setDepth(100);
    scene.cameras.main.setOrigin(0, 0).setZoom(RES);
    const draw = (v) =>
    {
        g.clear();
        g.fillStyle(0x2a2216, 1); g.fillRect(w / 2 - 160, h / 2 - 2, 320, 4);
        g.fillStyle(0xffd98a, 1); g.fillRect(w / 2 - 160, h / 2 - 2, 320 * v, 4);
    };
    draw(0);
    scene.askedFor = new Set();
    scene.load.on('addfile', (key, type) => { if (type === 'image' || type === 'spritesheet') { scene.askedFor.add(key); } });
    scene.load.on('progress', draw);
    scene.load.once('complete', () => { scene.load.off('progress', draw); g.destroy(); });
}

// A phone sometimes fails to load or decode one picture, and Phaser then draws a green box in its
// place for the rest of the scene. Call first in create(): if a picture is missing, this starts the
// scene over, which asks for the missing ones again, and returns true. After two tries it lets the
// scene go on without them.
export function askAgain (scene)
{
    const lost = [ ...(scene.askedFor || []) ].filter(k => !scene.textures.exists(k));
    scene.asks = lost.length ? (scene.asks || 0) + 1 : 0;
    scene.loadingAgain = lost.length > 0 && scene.asks <= 2;
    if (scene.loadingAgain) { scene.scene.restart(); }
    return scene.loadingAgain;
}
