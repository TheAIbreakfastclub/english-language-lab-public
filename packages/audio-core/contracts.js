export const ok = (value) => ({ kind: 'ok', value });
export const error = (code) => ({ kind: 'error', code, retryable: ['permission-denied', 'unavailable', 'timeout', 'cancelled'].includes(code) });
export const limits = { duration: 30, encodedBytes: 20 * 1024 * 1024, channels: 2, maxRate: 48000 };
/** Reference playback is bounded independently of capture and analysis. */
export const referenceLimits = Object.freeze({ duration: 300, encodedBytes: 32 * 1024 * 1024 });
