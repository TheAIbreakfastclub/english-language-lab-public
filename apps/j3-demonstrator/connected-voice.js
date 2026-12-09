// External voice practice. No API, accounts, microphone access or data transfer from ELL.
const host = document.getElementById('connected-voice');
if (host) {
  const level = document.getElementById('voice-level');
  const scenario = document.getElementById('voice-scenario');
  const prompt = document.getElementById('voice-prompt');
  const copy = document.getElementById('voice-copy');
  const status = document.getElementById('voice-status');
  const tasks = {
    conversation: 'Conduct a natural everyday conversation about planning an outing, travel or a hobby. Ask one question at a time and respond to the learner naturally.',
    shadowing: 'Run a listen-and-repeat exercise. Say one short natural sentence at a time, pause for the learner to repeat it, then repeat it more slowly if requested. Gradually introduce stress and connected speech. Let the learner compare by ear.',
    interview: 'Role-play an interview for a fictional internship or student project. Ask one question at a time and offer a brief opportunity to reformulate each answer.',
    pronunciation: 'Guide practice of English sound contrasts (thin/tin, fan/van, ship/sheep) and lexical stress using natural example sentences. Model each example, allow the learner to repeat, and invite self-comparison. Do not claim to diagnose individual phonemes or vocal anatomy.'
  };
  function update(){
    const band = ['A2','B1','B2','C1'].includes(level.value) ? level.value : 'B1';
    const task = tasks[scenario.value] || tasks.conversation;
    prompt.value = 'You are an English conversation coach for English Language Lab. The learner has selected '+band+' as a working practice level, not a certified proficiency level. '+task+' Speak naturally in English, adapt your pace and vocabulary to that working level, and give the learner time to finish. Use fictional examples only; do not ask for names, contact information or other personal data. Give brief constructive feedback on language use and communication; treat any comments on pronunciation as tentative, never as acoustic analysis. Do not assign a grade, official exam score or certified CEFR level. At the end, give two useful expressions and one concrete next step. Begin by explaining the task in one short sentence, then start the spoken activity.';
    status.textContent = '';
  }
  level.addEventListener('change', update);
  scenario.addEventListener('change', update);
  copy.addEventListener('click', async () => {
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw Error('Clipboard unavailable');
      await navigator.clipboard.writeText(prompt.value);
      status.textContent = 'Instructions copied. Open your chosen assistant, paste them and activate voice mode if available.';
    } catch {
      prompt.focus();
      prompt.select();
      status.textContent = 'Copy the selected instructions manually (Ctrl+C or your device copy command).';
    }
  });
  update();
}
