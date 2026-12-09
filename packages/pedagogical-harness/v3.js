import { reviewStructured } from '../content-schema/index.js';
export function startSession(lesson, mode, seed, attemptId, sourceAttemptId) {
    const references = (lesson.trials?.map(trial => trial.reference) ?? lesson.references).slice();
    if (lesson.trials) {
        let state = seed >>> 0;
        for (let i = references.length - 1; i > 0; i--) {
            state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
            const j = Math.floor(state / 0x100000000 * (i + 1));
            [references[i], references[j]] = [references[j], references[i]];
        }
    }
    else {
        references.splice(1);
    }
    return { lessonId: lesson.id, mode, attemptId, phase: 'diagnostic', references,
        trial: 0, completedTrials: 0, assisted: false, itemAssisted: false, outcomes: [],
        sourceAttemptId: lesson.tier === 'transfer' ? sourceAttemptId : undefined };
}
export function currentAnswer(session, lesson) {
    const trial = lesson.trials?.find(item => item.reference === session.references[session.trial]);
    return trial && lesson.answer.kind === 'choice' ? { ...lesson.answer, correct: trial.correct } : lesson.answer;
}
export function transition(session, lesson, event) {
    if (session.lessonId !== lesson.id || session.attemptId !== event.attemptId)
        return { kind: 'blocked', reason: 'stale' };
    const blocked = { kind: 'blocked', reason: 'phase' };
    const next = (phase, update = {}) => ({ kind: 'ok', session: { ...session, ...update, phase } });
    if (session.phase === 'complete' || session.phase === 'skipped')
        return blocked;
    if (event.kind === 'skip')
        return next('skipped');
    if (event.kind === 'assist') {
        if (!['perception', 'response', 'explanation', 'production', 'self-review', 'retry'].includes(session.phase) ||
            (session.mode === 'assessment' && ['perception', 'response'].includes(session.phase)))
            return { kind: 'blocked', reason: 'assistance' };
        return next(session.phase, { assisted: true, itemAssisted: true });
    }
    switch (session.phase) {
        case 'diagnostic': return event.kind === 'advance' ? next('perception') : blocked;
        case 'perception':
            return event.kind === 'heard' || (event.kind === 'advance' && session.itemAssisted && session.mode === 'practice')
                ? next(lesson.answer.kind === 'manual' ? 'production' : 'response') : blocked;
        case 'response':
        case 'self-review': {
            if (event.kind !== 'respond')
                return blocked;
            if (event.trial !== session.trial)
                return { kind: 'blocked', reason: 'stale' };
            const result = reviewStructured(currentAnswer(session, lesson), event.response);
            if (result === 'invalid')
                return { kind: 'blocked', reason: 'invalid-response' };
            const count = session.completedTrials + 1;
            const combined = session.result === 'review' || result === 'review' ? 'review' : result;
            if (session.phase === 'self-review')
                return next('retry', { result, completedTrials: count });
            if (result === 'manual')
                return blocked;
            const outcomes = [...session.outcomes, {
                    trial: session.trial, referenceId: session.references[session.trial], result, assisted: session.itemAssisted,
                }];
            if (count < session.references.length) {
                return next('perception', { result: combined, outcomes, itemAssisted: false, completedTrials: count, trial: session.trial + 1 });
            }
            return next('correction', { result: combined, outcomes, completedTrials: count });
        }
        case 'correction': return event.kind === 'advance' ? next('explanation') : blocked;
        case 'explanation': return event.kind === 'advance' ? next(lesson.transfer ? 'transfer' : 'retention') : blocked;
        case 'production':
            return event.kind === 'recorded' || (event.kind === 'advance' && session.itemAssisted && session.mode === 'practice')
                ? next('self-review') : blocked;
        case 'retry':
            return event.kind === 'recorded' || event.kind === 'advance' ? next(lesson.transfer ? 'transfer' : 'retention') : blocked;
        case 'transfer': return event.kind === 'advance' ? next('retention') : blocked;
        case 'retention': return event.kind === 'advance' ? next('complete') : blocked;
    }
}
