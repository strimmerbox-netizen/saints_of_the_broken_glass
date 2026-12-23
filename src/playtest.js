// The tester page: writes the switches into the links, and into this page's own address so that
// they are still set on the way back from a fight.
const boxes = [ ...document.querySelectorAll('input[type=checkbox]') ];
const asked = new URLSearchParams(location.search);
for (const b of boxes) { b.checked = asked.get(b.name) === 'on'; b.addEventListener('change', write); }

function write ()
{
    const on = new URLSearchParams(boxes.filter(b => b.checked).map(b => [ b.name, 'on' ]));
    history.replaceState(null, '', on.size ? `?${on}` : location.pathname);
    for (const a of document.querySelectorAll('a'))
    {
        const q = new URLSearchParams(on);
        if (a.dataset.start) { q.set('start', a.dataset.start); }
        a.href = q.size ? `index.html?${q}` : 'index.html';
    }
}
write();
// A browser may restore the boxes after this runs when the page comes back from its cache.
addEventListener('pageshow', write);
