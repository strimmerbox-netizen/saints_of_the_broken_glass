// Player options. They belong to the device, not to a save, because volume and
// screen comfort depend on where you are playing, not on whose progress it is.
const KEY = 'grisaille-options';
const OLD_KEY = 'sobg-settings';

export const DEFAULTS = {
    volAll: 8, volMusic: 7, volFx: 8, // 0 to 10
    shake: 2, // 0 off, 1 low, 2 full
    flashes: 10, // 0 to 10
    assist: true,
    touchSide: 'right',
    beamToggle: false,
    playData: true // testers only (src/track): send how their runs go
};

let cache = null;

export function loadSettings ()
{
    if (cache) { return cache; }
    let s = {};
    try
    {
        s = JSON.parse(localStorage.getItem(KEY)) || null;
        if (!s)
        {
            const old = JSON.parse(localStorage.getItem(OLD_KEY)) || {};
            s = {};
            if (old.shake === false) { s.shake = 0; }
            if (old.muted) { s.volAll = 0; }
            if (old.assist === false) { s.assist = false; }
        }
    }
    catch (e) { s = {}; }
    cache = Object.assign({}, DEFAULTS, s);
    return cache;
}

export function saveSettings ()
{
    try { localStorage.setItem(KEY, JSON.stringify(cache)); }
    catch (e) { /* storage may be unavailable */ }
}

// Sound effects volume, 0 to 1, from the All and Effects bars.
export function fxVolume (s = loadSettings()) { return (s.volAll / 10) * (s.volFx / 10); }

// Music volume, 0 to 1, from the All and Music bars.
export function musicVolume (s = loadSettings()) { return (s.volAll / 10) * (s.volMusic / 10); }

// How strong light flashes and bloom are, 0 to 1.
export function flashLevel (s = loadSettings()) { return s.flashes / 10; }
