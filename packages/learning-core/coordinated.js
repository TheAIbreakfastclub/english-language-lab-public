import { createEvidenceStore } from './evidence.js';
function database(factory) {
    return new Promise((resolve, reject) => {
        const request = factory.open('ell-evidence', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('revisions');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(Error('Evidence storage upgrade is blocked'));
    });
}
function transact(db, revision, write, apply) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction('revisions', write ? 'readwrite' : 'readonly');
        const table = tx.objectStore('revisions');
        const request = table.get(revision);
        let value;
        request.onsuccess = () => {
            try {
                const updated = apply(request.result);
                value = updated.value;
                if (updated.next)
                    table.put(updated.next, revision);
            }
            catch {
                tx.abort();
            }
        };
        tx.oncomplete = () => resolve(value);
        tx.onabort = () => reject(tx.error ?? Error('Evidence transaction aborted'));
    });
}
/** Browser writes use atomic IndexedDB snapshots. The namespaced localStorage mirror preserves J8 migration. */
export function createCoordinatedEvidenceStore(revision, storage, locks, indexedStore) {
    const local = createEvidenceStore(revision);
    const namespace = 'ell:j3:evidence:' + revision;
    const exposure = namespace + ':first';
    let latest = createEvidenceStore(revision, storage);
    let ready;
    const open = () => ready ??= database(indexedStore);
    function openSnapshot(snapshot) {
        const values = new Map();
        if (snapshot[0] !== null)
            values.set(namespace, snapshot[0]);
        if (snapshot[1] !== null)
            values.set(exposure, snapshot[1]);
        return { getItem: (key) => values.get(key) ?? null,
            setItem: (key, value) => { values.set(key, value); },
            removeItem: (key) => { values.delete(key); } };
    }
    function takeSnapshot(from) {
        return [from.getItem(namespace), from.getItem(exposure)];
    }
    const fresh = () => indexedStore ? latest : storage ? createEvidenceStore(revision, storage) : local;
    async function refresh() {
        if (!indexedStore || !storage)
            return;
        try {
            const current = await transact(await open(), revision, false, snapshot => ({ value: snapshot }));
            if (current)
                latest = createEvidenceStore(revision, openSnapshot(current));
        }
        catch { /* Existing migration data remains readable when the database is unavailable. */ }
    }
    async function mutate(callback) {
        if (!storage)
            return callback(local);
        if (!locks)
            return undefined;
        try {
            return await locks.request(namespace, async () => {
                if (!indexedStore)
                    return callback(fresh());
                const result = await transact(await open(), revision, true, snapshot => {
                    const handle = openSnapshot(snapshot ?? takeSnapshot(storage));
                    const value = callback(createEvidenceStore(revision, handle));
                    const next = takeSnapshot(handle);
                    return { value: { value, next }, next };
                });
                latest = createEvidenceStore(revision, openSnapshot(result.next));
                // Durable data was committed atomically. Legacy mirror failure cannot roll it back.
                try {
                    for (const [key, value] of [[namespace, result.next[0]], [exposure, result.next[1]]]) {
                        if (value === null)
                            storage.removeItem(key);
                        else
                            storage.setItem(key, value);
                    }
                }
                catch { /* The IndexedDB snapshot is authoritative. */ }
                return result.value;
            });
        }
        catch {
            return undefined;
        }
    }
    return {
        namespace, refresh,
        records: () => fresh().records(),
        firstExposures: () => fresh().firstExposures(),
        async record(value) { return (await mutate(store => store.record(value))) === true; },
        async recordBatch(values) {
            return (await mutate(store => {
                let complete = true;
                for (const value of values)
                    if (!store.record(value))
                        complete = false;
                return complete;
            })) === true;
        },
        async clear() { return (await mutate(store => store.clear())) === true; },
    };
}
