// The tester page: writes the switches into the links, and into this page's own address so that
// they are still set on the way back from a fight.
import { claimTester, noticeShown } from './track/track.js';

// Read before write() below takes the code out of the address.
if (claimTester()) { document.getElementById('told').hidden = false; noticeShown(); }

const boxes = [ ...document.querySelectorAll('input[type=checkbox]') ];
const asked = new URLSearchParams(location.search);
const usual = (b) => b.dataset.default || 'off';     // how the game is without the switch
const yes = (b) => b.dataset.on || 'on';              // what the address says when it is on
const state = (b) => b.checked ? yes(b) : 'off';
for (const b of boxes) { b.checked = (asked.get(b.name) || usual(b)) === yes(b); b.addEventListener('change', write); }

function write ()
{
    const set = new URLSearchParams(boxes.filter(b => state(b) !== usual(b)).map(b => [ b.name, state(b) ]));
    history.replaceState(null, '', set.size ? `?${set}` : location.pathname);
    for (const a of document.querySelectorAll('a'))
    {
        const q = new URLSearchParams(set);
        if (a.dataset.start) { q.set('start', a.dataset.start); }
        a.href = q.size ? `index.html?${q}` : 'index.html';
    }
}
write();
// A browser may restore the boxes after this runs when the page comes back from its cache.
addEventListener('pageshow', write);
