// What one beam did about the bell: 'bent' (hit it after a bend), 'direct' (hit it with no bend),
// 'past' (went through glass and missed it), 'miss', or 'dim' (no light left, stopped at glass).
export function beamResult (trace, bellId, glassIds, dim)
{
    if (!trace) { return null; }
    const h = trace.hits.find(q => q.id === bellId);
    if (h) { return h.bendsBefore ? 'bent' : 'direct'; }
    const glass = trace.hits.some(q => glassIds.has(q.id));
    return dim && glass ? 'dim' : glass ? 'past' : 'miss';
}
