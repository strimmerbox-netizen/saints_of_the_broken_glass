// Makes tester links. The names beside them stay on this device; the game only ever sees the code.
import { KEY } from './track/config.js';
import { markOwner } from './track/track.js';

const LIST = 'grisaille-invites';
const FIRST = [ 'amber', 'cobalt', 'copper', 'garnet', 'gilded', 'indigo', 'ivory', 'jade', 'leaded', 'opal', 'rose', 'ruby', 'silver', 'smoke', 'umber', 'violet' ];
const SECOND = [ 'arch', 'bell', 'candle', 'finch', 'heron', 'lantern', 'moth', 'organ', 'raven', 'spire', 'sparrow', 'thorn', 'tower', 'vault', 'window', 'wren' ];

const $ = (id) => document.getElementById(id);
const any = (a) => a[Math.floor(Math.random() * a.length)];
const link = (code) => new URL(`index.html?tester=${code}`, location.href).href;
let list = [];
try { list = JSON.parse(localStorage.getItem(LIST)) || []; } catch (e) { list = []; }
const save = () => { try { localStorage.setItem(LIST, JSON.stringify(list)); } catch (e) { /* storage may be blocked */ } };

markOwner();
$('off').hidden = !!KEY;

function row (t)
{
    const li = $('row').content.firstElementChild.cloneNode(true);
    const name = li.querySelector('input');
    name.value = t.name;
    name.addEventListener('input', () => { t.name = name.value; save(); });
    li.querySelector('.code').textContent = t.code;
    li.querySelector('.link').textContent = link(t.code);
    const send = li.querySelector('.send');
    send.addEventListener('click', async () =>
    {
        if (navigator.share) { navigator.share({ title: 'Grisaille playtest', url: link(t.code) }).catch(() => {}); return; }
        try { await navigator.clipboard.writeText(link(t.code)); send.textContent = 'Copied'; }
        catch (e) { send.textContent = 'Copy the link above'; }
        setTimeout(() => { send.textContent = 'Send link'; }, 1600);
    });
    return li;
}

function draw () { $('list').replaceChildren(...list.map(row)); $('none').hidden = list.length > 0; }

$('new').addEventListener('click', () =>
{
    let code;
    do { code = `${any(FIRST)}-${any(SECOND)}-${10 + Math.floor(Math.random() * 90)}`; } while (list.some(t => t.code === code));
    list.unshift({ code, name: '' });
    save();
    draw();
    $('list').querySelector('input').focus();
});
draw();
