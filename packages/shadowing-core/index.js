export const validPhrase = (phrase, duration) => Number.isFinite(duration) && Number.isFinite(phrase.start) && Number.isFinite(phrase.end) &&
    phrase.start >= 0 && phrase.end <= duration && phrase.end - phrase.start >= 0.1;
export const transcriptStage = (round) => round === 0 ? 'full' : round === 1 ? 'cue' : 'hidden';
export function waitForPlaybackEnd(player, signal) {
    if (signal.aborted || player.error)
        return Promise.resolve(false);
    if (player.ended)
        return Promise.resolve(true);
    return new Promise(resolve => {
        const finish = (ok) => {
            player.removeEventListener('ended', finishOk);
            for (const event of ['error', 'emptied'])
                player.removeEventListener(event, finishNo);
            player.removeEventListener('pause', onPause);
            signal.removeEventListener('abort', finishNo);
            resolve(ok);
        };
        const finishOk = () => finish(true);
        const finishNo = () => finish(false);
        player.addEventListener('ended', finishOk, { once: true });
        const onPause = () => finish(player.ended);
        for (const event of ['error', 'emptied'])
            player.addEventListener(event, finishNo, { once: true });
        player.addEventListener('pause', onPause, { once: true });
        signal.addEventListener('abort', finishNo, { once: true });
    });
}
export async function compareSequentially(play, ended, signal) {
    if (signal.aborted || !await play('reference') || signal.aborted || !await ended(signal) || signal.aborted)
        return false;
    return await play('learner') && !signal.aborted;
}
/** A generation ticket separates reference changes from pending capture/review work. */
export function referenceGeneration() {
    let generation = 0;
    return { replace: () => ++generation, current: () => generation, accepts: (ticket) => generation === ticket };
}
