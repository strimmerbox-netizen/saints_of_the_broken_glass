// A page with no game running, to tell apart three ways of playing the same music on a phone:
// the browser's plain audio player, Web Audio playing the mp3, and Web Audio playing the
// stems made in code (as the game does). Open audiotest.html.
import { placeholderStems } from './musicTones.js';
import { TRACKS } from './musicData.js';

let ctx = null, el = null, src = null;
const info = document.getElementById('info');
const mp3 = 'audio/test.mp3';

function context ()
{
    if (!ctx)
    {
        ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'balanced' });
    }
    if (ctx.state === 'suspended') { ctx.resume(); }
    info.textContent = 'Sample rate ' + ctx.sampleRate + ' Hz, buffer ' + Math.round((ctx.baseLatency || 0) * 1000) + ' ms, output ' + Math.round((ctx.outputLatency || 0) * 1000) + ' ms';
    return ctx;
}

function stop ()
{
    if (el) { el.pause(); el = null; }
    if (src) { try { src.stop(); } catch (e) { /* stopped */ } src = null; }
}

function play (buf)
{
    const c = context();
    src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = c.createGain();
    g.gain.value = 0.5;
    src.connect(g).connect(c.destination);
    src.start();
}

document.getElementById('a').onclick = () => { stop(); el = new Audio(mp3); el.loop = true; el.play(); info.textContent = 'Plain audio player'; };
document.getElementById('b').onclick = async () =>
{
    stop();
    const c = context();
    const data = await (await fetch(mp3)).arrayBuffer();
    play(await c.decodeAudioData(data));
};
document.getElementById('c').onclick = () =>
{
    stop();
    const c = context();
    const st = placeholderStems(TRACKS.act1, c.sampleRate);
    const n = st.bed.length;
    const b = c.createBuffer(1, n, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) { d[i] = 0.6 * (st.bed[i] + st.pulse[i] + st.edge[i]); }
    play(b);
};
document.getElementById('stop').onclick = stop;
