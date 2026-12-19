// The fight HUD drawn as leaded stained glass: dark lead lines, a thin gold rim,
// and glass panes with a light top edge and a deep lower edge. Everything is Graphics,
// so it stays sharp at any resolution and panes can flash or pulse.

export const LEAD = 0x141217;
export const GOLD = 0xb8893c;
export const GOLD_DIM = 0x6b5430;

// Glass colors: [top light, body, bottom deep]
export const GLASS = {
    rose: [ 0xff9a8a, 0xd2262e, 0x7a0f18 ],
    amber: [ 0xfff3c4, 0xf2b33d, 0xa8621a ],
    bronze: [ 0xe9c79a, 0xa8763c, 0x5a3a18 ],
    empty: [ 0x3a2f36, 0x261c22, 0x1a1418 ]
};

// One pane: three bands fake a curved glass surface.
export function pane (g, x, y, w, h, col, alpha = 1)
{
    if (w <= 0) { return; }
    // Bevelled jewel: deep rim, bright body, a light glint on the top edge.
    g.fillStyle(col[2], alpha); g.fillRect(x, y, w, h);
    const b = Math.max(1.5, Math.min(w, h) * 0.16);
    g.fillStyle(col[1], alpha); g.fillRect(x + b, y + b, w - 2 * b, h - 2 * b);
    g.fillStyle(col[0], 0.75 * alpha); g.fillRect(x + b, y + b, w - 2 * b, Math.max(1, h * 0.22));
}

// A bar of n panes in a lead frame with a pointed end, filled to fraction k.
// opts: { color, n, glow (0..1), flash (0..1) }
export function glassBar (g, x, y, w, h, k, opts)
{
    const n = Math.max(1, opts.n || 10);
    const pad = Math.max(3, h * 0.2);
    const tip = h * 0.5 + pad;
    // Lead frame and gold rim
    const pts = [ x - pad, y - pad, x + w + pad, y - pad, x + w + pad + tip, y + h / 2, x + w + pad, y + h + pad, x - pad, y + h + pad ];
    const poly = [];
    for (let i = 0; i < pts.length; i += 2) { poly.push({ x: pts[i], y: pts[i + 1] }); }
    g.fillStyle(LEAD, 0.92); g.fillPoints(poly, true);
    g.lineStyle(2.5, GOLD, 1); g.strokePoints(poly, true);
    // Glow behind lit panes
    if (opts.glow > 0 && k > 0)
    {
        g.fillStyle(opts.color[1], 0.18 * opts.glow); g.fillRect(x - pad - 4, y - pad - 4, w * k + 2 * pad + 8, h + 2 * pad + 8);
    }
    const gap = Math.max(2, Math.round(h * 0.16));
    const pw = (w - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++)
    {
        const px = x + i * (pw + gap);
        const fill = Math.max(0, Math.min(1, k * n - i));
        pane(g, px, y, pw, h, GLASS.empty);
        if (fill > 0) { pane(g, px, y, pw * fill, h, opts.color, opts.alpha ?? 1); }
        // A fully lost pane shows cracks, so damage reads as broken glass.
        if (opts.cracks && fill <= 0) { crack(g, px, y, pw, h, i); }
        g.lineStyle(1, GOLD_DIM, 0.9); g.strokeRect(px, y, pw, h);
    }
    // The point: a small jewel of the bar's color
    const full = k >= 0.999;
    g.fillStyle(full ? opts.color[1] : GLASS.empty[1], 1);
    g.fillTriangle(x + w + 2, y + 1, x + w + tip - 1, y + h / 2, x + w + 2, y + h - 1);
    if (opts.flash > 0) { g.fillStyle(0xffffff, 0.55 * opts.flash); g.fillRect(x, y, w, h); }
}

// A round glass jewel that fills like a clock face while a cooldown runs.
export function roundel (g, x, y, r, k, col, glow = 1)
{
    g.fillStyle(LEAD, 0.92); g.fillCircle(x, y, r + 3);
    if (k >= 1)
    {
        for (let i = 3; i > 0; i--) { g.fillStyle(col[1], 0.08 * glow); g.fillCircle(x, y, r + 3 + i * 3); }
        g.fillStyle(col[2], 1); g.fillCircle(x, y, r);
        g.fillStyle(col[1], 1); g.fillCircle(x - r * 0.08, y - r * 0.08, r * 0.82);
        g.fillStyle(col[0], 0.9); g.fillCircle(x - r * 0.28, y - r * 0.3, r * 0.38);
        g.lineStyle(2, GOLD, 1); g.strokeCircle(x, y, r + 2);
    }
    else
    {
        g.fillStyle(GLASS.empty[1], 1); g.fillCircle(x, y, r);
        if (k > 0)
        {
            g.fillStyle(col[1], 0.75);
            g.slice(x, y, r, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2, false);
            g.fillPath();
        }
        g.lineStyle(2, GOLD_DIM, 1); g.strokeCircle(x, y, r + 2);
    }
}

// Portrait medallion rings, drawn around the portrait image.
export function medallion (g, x, y, r)
{
    g.fillStyle(0x000000, 0.35); g.fillCircle(x, y + 4, r + 12);
    // Rose glass behind the portrait, split by lead like a small rose window.
    g.fillStyle(GLASS.rose[2], 1); g.fillCircle(x, y, r);
    g.fillStyle(GLASS.rose[1], 0.85); g.fillCircle(x, y - r * 0.05, r * 0.9);
    g.lineStyle(2, LEAD, 0.8);
    for (let i = 0; i < 12; i++) { const t = i * Math.PI / 6; g.lineBetween(x + Math.cos(t) * r * 0.55, y + Math.sin(t) * r * 0.55, x + Math.cos(t) * r, y + Math.sin(t) * r); }
    g.strokeCircle(x, y, r * 0.55);
    g.lineStyle(7, LEAD, 1); g.strokeCircle(x, y, r + 7);
    g.lineStyle(4, GOLD, 1); g.strokeCircle(x, y, r + 2);
    g.lineStyle(1.5, GOLD_DIM, 1); g.strokeCircle(x, y, r + 11);
}

// A touch button: dark glass in lead with a gold rim, or lit glass when lit is set.
export function glassButton (g, x, y, r, ready, k, lit)
{
    g.fillStyle(0x000000, 0.3); g.fillCircle(x, y + 5, r + 8);
    g.fillStyle(LEAD, 0.9); g.fillCircle(x, y, r + 6);
    if (lit && ready)
    {
        for (let i = 4; i > 0; i--) { g.fillStyle(lit[1], 0.07); g.fillCircle(x, y, r + 6 + i * 5); }
        g.fillStyle(lit[2], 1); g.fillCircle(x, y, r);
        g.fillStyle(lit[1], 1); g.fillCircle(x - r * 0.06, y - r * 0.06, r * 0.84);
        g.fillStyle(lit[0], 0.75); g.fillCircle(x - r * 0.22, y - r * 0.26, r * 0.45);
    }
    else
    {
        g.fillStyle(0x2c2733, ready ? 0.85 : 0.6); g.fillCircle(x, y, r);
        g.fillStyle(0x4a4252, ready ? 0.5 : 0.25); g.fillCircle(x - r * 0.2, y - r * 0.25, r * 0.5);
        if (!ready && k > 0)
        {
            g.lineStyle(5, lit ? lit[1] : 0xe8d9b4, 0.7);
            g.beginPath(); g.arc(x, y, r - 6, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); g.strokePath();
        }
    }
    g.lineStyle(3, ready ? GOLD : GOLD_DIM, 1); g.strokeCircle(x, y, r + 3);
}

// Hairline cracks across a lost pane, the same pattern every time for a given pane.
function crack (g, x, y, w, h, seed)
{
    const r = (k) => { const v = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
    const cx = x + w * (0.3 + 0.4 * r(1));
    const cy = y + h * (0.3 + 0.4 * r(2));
    g.lineStyle(1, 0x9a8f86, 0.7);
    for (let k = 0; k < 4; k++)
    {
        const t = k * Math.PI / 2 + r(k + 3) * 1.2;
        g.lineBetween(cx, cy, Math.max(x, Math.min(x + w, cx + Math.cos(t) * w)), Math.max(y, Math.min(y + h, cy + Math.sin(t) * h)));
    }
}
