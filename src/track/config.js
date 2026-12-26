// Where play data goes. The key is PostHog's project key ("phc_..."): it can only add events, not
// read them, so it is meant to be public. With no key nothing is recorded or sent, and testers see no notice.
export const KEY = import.meta.env.VITE_TRACK_KEY ?? 'phc_s3Raar4wy2GofLvuVtoMQc5txSWfPQWaMaJzQb3dXxG4';
export const HOST = 'https://eu.i.posthog.com';
