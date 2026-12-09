import { error, ok, referenceLimits } from './contracts.js';
/** Read a same-origin reference within the encoded budget, including chunked responses. */
export async function fetchReference(url, signal) {
    if (signal?.aborted)
        return error('cancelled');
    if (!globalThis.location || url.origin !== location.origin ||
        !['http:', 'https:'].includes(url.protocol))
        return error('bad-input');
    try {
        const response = await fetch(url, { signal, redirect: 'error' });
        if (!response.ok || !response.body)
            return error('unavailable');
        const reader = response.body.getReader();
        try {
            if (Number(response.headers.get('Content-Length')) > referenceLimits.encodedBytes) {
                await reader.cancel();
                return error('limit');
            }
            const parts = [];
            let bytes = 0;
            for (;;) {
                const { value, done } = await reader.read();
                if (done)
                    break;
                bytes += value.byteLength;
                if (bytes > referenceLimits.encodedBytes) {
                    await reader.cancel();
                    return error('limit');
                }
                parts.push(new Uint8Array(value).buffer);
            }
            return ok(new Blob(parts, { type: 'audio/wav' }));
        }
        finally {
            reader.releaseLock();
        }
    }
    catch {
        return error(signal?.aborted ? 'cancelled' : 'unavailable');
    }
}
