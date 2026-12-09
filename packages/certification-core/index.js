import { reviewStructured } from '../content-schema/index.js';
export const version = '1.0.0';
export const formats = {
    'question-response': ['Listen and choose the best reply.', 'choice', 'listening'],
    conversation: ['Listen to the exchange and answer.', 'choice', 'listening'],
    talk: ['Listen to the talk and answer.', 'choice', 'listening'],
    'listen-choose-response': ['Listen and choose a response.', 'choice', 'listening'],
    announcement: ['Listen to the announcement and answer.', 'choice', 'listening'],
    'academic-talk': ['Listen to a general-interest academic talk and answer.', 'choice', 'listening'],
    'listen-repeat': ['Listen, repeat and use the manual review checklist.', 'manual', 'speaking'],
    interview: ['Give a spoken response and review it by ear.', 'manual', 'speaking'],
    'listening-mcq': ['Listen and choose an answer.', 'choice', 'listening'],
    'sentence-completion': ['Listen and complete the sentence.', 'slots', 'listening'],
    viewpoint: ['Listen for the speaker’s point of view.', 'choice', 'listening'],
    'integrated-sources': ['Use all source documents and complete the decision details.', 'slots', 'integration'],
    'spoken-message': ['Leave a message that conveys the necessary information.', 'manual', 'speaking'],
    interaction: ['Prepare your response, then practise with a partner.', 'manual', 'speaking'],
    'spoken-response': ['Record a reply and review its clarity and completeness.', 'manual', 'speaking'],
};
const profilesList = [];
function profile(id, family, title, source, publishedContext, supported, seconds, plays) {
    const value = { id, family, title, version, reviewed: '2026-12-09', source, publishedContext, formats: supported, seconds, plays };
    profilesList.push(value);
    return value;
}
profile('toeic-lr', 'TOEIC', 'TOEIC Listening and Reading', 'https://www.ets.org/toeic/about/listening-reading.html', 'Listening: 100 questions, 45 minutes; Reading: 100 questions, 75 minutes.', ['question-response', 'conversation', 'talk'], 420, [3, 1]);
profile('toeic-sw', 'TOEIC', 'TOEIC Speaking', 'https://www.ets.org/toeic/about/speaking-writing.html', 'Speaking: 11 questions, about 20 minutes. Writing excluded here.', ['spoken-response'], 180, [3, 1]);
profile('toefl-ibt-2026-01', 'TOEFL', 'TOEFL iBT · January 2026', 'https://www.ets.org/toefl/test-takers/ibt/about/content.html', 'Listening base: 47 items / 29 min; Speaking: 11 items / 8 min. Adaptive routing is outside this practice.', ['listen-choose-response', 'announcement', 'academic-talk', 'listen-repeat', 'interview'], 600, [3, 1]);
for (const [level, id, route, context] of [
    ['A2', 'key', 'key', 'Reading and Writing, Listening, paired Speaking.'],
    ['B1', 'preliminary', 'preliminary', 'Four skill papers with paired Speaking.'],
    ['B2', 'first', 'first', 'Reading and Use of English, Writing, Listening, paired Speaking.'],
    ['C1', 'advanced', 'advanced', 'Reading and Use of English, Writing, Listening, paired or grouped Speaking.'],
])
    profile('cambridge-' + level.toLowerCase() + '-' + id, 'Cambridge', 'Cambridge ' + level + ' ' + id[0].toUpperCase() + id.slice(1), 'https://www.cambridgeenglish.org/exams-and-tests/qualifications/' + route + '/format/', context, level === 'A2' ? ['listening-mcq'] : ['listening-mcq', 'sentence-completion', 'viewpoint'], 480, [4, 2]);
for (const [level, context] of [['B1', 'Two-hour scenario with reception, written response and oral voice message.'],
    ['B2', 'Three-hour scenario with reception, written production and oral interaction.'],
    ['C1', 'Integrated dossier, individual oral presentation and group discussion.']])
    profile('cles-en-' + level.toLowerCase(), 'CLES', 'CLES English ' + level, 'https://www.certification-cles.fr/se-preparer/deroule-des-epreuves/', context, level === 'B1' ? ['integrated-sources', 'spoken-message'] : ['integrated-sources', 'interaction'], 600, [4, 2]);
export const profiles = profilesList;
export const disclaimer = 'This profile is indicative and intended for formative learning purposes only. It does not constitute an official assessment, certification or guarantee of examination performance.';
export function createSession(pack, mode, now) {
    const profile = profiles.find(row => row.id === pack.profile);
    if (!profile || !pack.groups.length)
        throw Error('Invalid profile or empty session');
    const ids = new Set();
    const items = pack.groups.flatMap(group => group.tasks.map(task => {
        if (ids.has(task.id) || !profile.formats.includes(task.format) || formats[task.format][1] !== task.answer.kind)
            throw Error('Invalid task format');
        ids.add(task.id);
        return { task, group };
    }));
    if (!items.length)
        throw Error('Empty session');
    const deadline = mode === 'timed' ? now() + profile.seconds * 1000 : Infinity;
    const results = new Map();
    const plays = new Map();
    const exposures = { completed: 0, interrupted: 0, segment: 0 };
    let position = 0, closed = false, number = 0;
    let active;
    const completedSources = new Set();
    function interrupt() {
        if (active?.started)
            exposures.interrupted++;
        active = undefined;
    }
    function finish() { interrupt(); closed = true; }
    function check() { if (!closed && now() >= deadline)
        finish(); }
    function advance(result) {
        interrupt();
        results.set(items[position++].task.id, result);
        if (position === items.length)
            finish();
    }
    return {
        deadline,
        current() { check(); return closed ? undefined : items[position]; },
        assisted: false,
        reveal() { check(); if (closed)
            return true; if (mode === 'timed')
            return false; this.assisted = true; return true; },
        reserve(source, segment = false) {
            check();
            if (closed || active || (segment && mode === 'timed'))
                return undefined;
            const group = items[position].group;
            if (!group.audio.includes(source) || (plays.get(source) ?? 0) >= profile.plays[mode === 'timed' ? 1 : 0])
                return undefined;
            active = { ticket: ++number, started: false, group: group.id, source, segment };
            return number;
        },
        started(ticket) {
            check();
            if (active?.ticket !== ticket || active.started)
                return false;
            active.started = true;
            plays.set(active.source, (plays.get(active.source) ?? 0) + 1);
            return true;
        },
        settle(ticket, completed) {
            check();
            if (active?.ticket !== ticket)
                return;
            if (active.started && completed) {
                if (active.segment)
                    exposures.segment++;
                else {
                    exposures.completed++;
                    completedSources.add(active.source);
                }
                active = undefined;
            }
            else
                interrupt();
        },
        submit(response) {
            check();
            if (closed)
                return false;
            const { task, group } = items[position];
            if (task.partner || group.audio.some(source => !completedSources.has(source)))
                return false;
            const result = reviewStructured(task.answer, response);
            if (result === 'invalid')
                return false;
            advance(result);
            return true;
        },
        skip() { check(); if (closed)
            return false; advance('skipped'); return true; },
        finish,
        report() {
            check();
            return {
                closed, remainingSeconds: closed ? 0 : mode === 'timed' ? Math.ceil((deadline - now()) / 1000) : null,
                exposures: { ...exposures }, items: items.map(({ task }) => ({ ...task, result: results.get(task.id) ?? 'incomplete' })),
            };
        },
    };
}
export function evidenceId(session, task) { return 'cert:' + session + ':' + task; }
export function formativeProfile(catalogue, evidence, profileId) {
    const eligible = catalogue.filter(pack => !profileId || pack.profile === profileId);
    const skills = new Map();
    const bands = new Set();
    for (const pack of eligible)
        for (const group of pack.groups)
            for (const task of group.tasks) {
                const current = skills.get(task.skill) ?? { skill: task.skill, covered: 0, planned: 0, matched: 0, manual: 0 };
                current.planned++;
                const latest = evidence.slice().reverse().find(row => row.lessonId === evidenceId(pack.id, task.id) &&
                    (task.answer.kind === 'manual' ? row.manualReview : row.objective === 'match' || row.objective === 'review'));
                if (latest) {
                    current.covered++;
                    bands.add(pack.band);
                    if (latest.objective === 'match')
                        current.matched++;
                    if (latest.manualReview)
                        current.manual++;
                }
                skills.set(task.skill, current);
            }
    const rows = [...skills.values()];
    const covered = rows.reduce((sum, row) => sum + row.covered, 0);
    const planned = rows.reduce((sum, row) => sum + row.planned, 0);
    return { status: 'insufficient evidence', provisionalCefrEstimate: null, practicedBands: [...bands].sort(),
        covered, planned, skills: rows, readiness: covered ? 'Practice evidence recorded; independent readiness evidence unavailable' : 'Insufficient evidence',
        uncertainty: 'Uncalibrated original tasks, synthetic audio, self-selection and manual speaking review. No proficiency band can be inferred.',
        recommendations: rows.flatMap(row => row.covered < row.planned ? ['Try an unseen ' + row.skill + ' task.'] :
            row.matched + row.manual < row.covered ? ['Review the evidence for ' + row.skill + ' responses.'] : []).slice(0, 4),
    };
}
