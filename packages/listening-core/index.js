export function playbackEvidence() {
    let active;
    let next = 0;
    const counts = { started: 0, completed: 0, interrupted: 0, segment: 0 };
    return {
        start(segment = false) {
            if (active)
                counts.interrupted++;
            active = { ticket: ++next, segment };
            counts.started++;
            return next;
        },
        settle(ticket, completed) {
            if (active?.ticket !== ticket)
                return;
            if (!completed)
                counts.interrupted++;
            else if (active.segment)
                counts.segment++;
            else
                counts.completed++;
            active = undefined;
        },
        counts: () => ({ ...counts }),
    };
}
export function listeningControls(policy, assessment) {
    const limit = assessment ? policy.assessment : policy.practice;
    if (!Number.isInteger(limit) || limit < 1 || limit > 20)
        throw new RangeError('Invalid playback budget');
    let used = 0, pending = false, disposed = false, assistance = 0;
    let operation = 0;
    return {
        remaining: () => limit - used,
        assistance: () => assistance,
        reveal(transcript, afterResponse) {
            if (disposed || (assessment && !afterResponse))
                return undefined;
            assistance++;
            return assistance === 1 && !afterResponse ? policy.cue : transcript;
        },
        async play(start) {
            if (disposed)
                return 'cancelled';
            if (pending)
                return 'busy';
            if (used >= limit)
                return 'limited';
            const id = ++operation;
            pending = true;
            try {
                const started = await start();
                if (disposed || id !== operation)
                    return 'cancelled';
                if (!started)
                    return 'failed';
                used++;
                return 'playing';
            }
            catch {
                return disposed || id !== operation ? 'cancelled' : 'failed';
            }
            finally {
                if (id === operation)
                    pending = false;
            }
        },
        dispose() { disposed = true; operation++; pending = false; },
    };
}
