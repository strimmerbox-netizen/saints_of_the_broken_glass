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
