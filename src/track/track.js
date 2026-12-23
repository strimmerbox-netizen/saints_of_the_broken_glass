// Records how invited testers play. Nothing is recorded unless this device was opened with a tester
// link (?tester=code, made on invite.html), so John's own play, visitors and the bots stay out of it.
// Events wait in this browser until they are sent, so a lost connection only delays them.
import { KEY, HOST } from './config.js';
import { loadSettings } from '../game/settings.js';

const CODE = 'grisaille-tester';       // this device's tester code
const OWNER = 'grisaille-owner';       // set by invite.html: this device never records
const NOTICE = 'grisaille-tester-told'; // the code whose notice has been shown
const QUEUE = 'grisaille-play-data';
const MAX_QUEUE = 400;
const MAX_BODY = 55000;                 // a request sent while the page closes may hold 64 KB
const EVERY = 15000;

const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const put = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* storage may be blocked */ } };
// randomUUID needs a secure page; getRandomValues does not.
const uuid = () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));

export const cleanCode = (c) => /^[a-z0-9-]{3,30}$/.test(c || '') ? c : null;

let code = null;
let common = {};
let queue = [];
let started = false;
const sending = new Set();

// Reads the tester code from the link, or from an earlier visit. Returns it, or null.
export function claimTester ()
{
    const asked = cleanCode(new URLSearchParams(location.search).get('tester'));
    const mine = get(OWNER);
    if (asked && !mine) { put(CODE, asked); }
    // A browser driven by a script (the check scripts) is not a person.
    code = KEY && !mine && !navigator.webdriver ? asked || cleanCode(get(CODE)) : null;
    return code;
}

export function markOwner () { put(OWNER, '1'); put(CODE, null); put(QUEUE, null); }

export function isTester () { return !!code; }

export function noticeDue () { return !!code && get(NOTICE) !== code; }
export function noticeShown () { put(NOTICE, code); }

export function startTracking (props)
{
    if (!code || started) { return; }
    started = true;
    common = { ...props, tester: code, session: uuid(), $process_person_profile: false, $geoip_disable: true };
    try { queue = JSON.parse(get(QUEUE)) || []; } catch (e) { queue = []; }
    let errors = 0;
    const onError = (m) => { if (errors++ < 5) { track('error', { message: String(m).slice(0, 200) }); } };
    addEventListener('error', (e) => onError(e.message));
    addEventListener('unhandledrejection', (e) => onError(e.reason && e.reason.message || e.reason));
    document.addEventListener('visibilitychange', () => { if (document.hidden) { flush(); } });
    addEventListener('pagehide', () => flush());
    setInterval(flush, EVERY);
}

export function track (event, props = {})
{
    if (!started) { return; }
    if (!loadSettings().playData) { forget(); return; }
    queue.push({ event, distinct_id: code, uuid: uuid(), timestamp: new Date().toISOString(), properties: { ...common, ...props } });
    if (queue.length > MAX_QUEUE) { queue.splice(0, queue.length - MAX_QUEUE); }
    put(QUEUE, JSON.stringify(queue));
}

// Turned off in Options: whatever has not been sent yet is thrown away.
export function forget () { queue = []; put(QUEUE, null); }

export function flush ()
{
    // Nothing leaves the device before the tester has seen the notice about it.
    if (!started || !queue.length || noticeDue()) { return; }
    if (!loadSettings().playData) { forget(); return; }
    const batch = [];
    let size = 0;
    for (const e of queue)
    {
        if (sending.has(e.uuid)) { continue; }
        size += new TextEncoder().encode(JSON.stringify(e)).length;
        if (batch.length && size > MAX_BODY) { break; }
        batch.push(e);
    }
    if (!batch.length) { return; }
    const ids = new Set(batch.map(e => e.uuid));
    for (const id of ids) { sending.add(id); }
    // Each event keeps its id, so one that is sent twice is counted once.
    fetch(`${HOST}/batch/`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ api_key: KEY, sent_at: new Date().toISOString(), batch }) })
        .then(r => { if (r.ok) { queue = queue.filter(e => !ids.has(e.uuid)); put(QUEUE, queue.length ? JSON.stringify(queue) : null); } })
        .catch(() => { /* offline or blocked: they stay for the next try */ })
        .finally(() => { for (const id of ids) { sending.delete(id); } });
}
