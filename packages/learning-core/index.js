import { steps } from '../content-schema/index.js';
/** Persists only the current phase for a known exercise in this pack revision. */
export function createProgress(revision, ids, storage) {
    const validIds = new Set(ids);
    const namespace = 'ell:' + revision + ':';
    const fallback = new Map();
    const validPhase = (value) => Number.isInteger(value) && value >= 0 && value < steps.length;
    return {
        read(id) {
            if (!validIds.has(id))
                return 0;
            if (fallback.has(id))
                return fallback.get(id);
            try {
                const value = Number(storage?.getItem(namespace + id) ?? 0);
                return validPhase(value) ? value : 0;
            }
            catch {
                return 0;
            }
        },
        save(id, phase) {
            if (!validIds.has(id) || !validPhase(phase))
                return;
            fallback.set(id, phase);
            try {
                storage?.setItem(namespace + id, String(phase));
            }
            catch { }
        },
        clear() {
            let complete = true;
            for (const id of validIds) {
                fallback.set(id, 0);
                try {
                    storage?.removeItem(namespace + id);
                }
                catch {
                    complete = false;
                }
            }
            return complete;
        },
    };
}
