// View navigation only. Never recreate, reset or hide active recording controls during capture.
const main = document.getElementById('main');
const sections = [...main.querySelectorAll(':scope > section')];
const links = [...document.querySelectorAll('.lab-nav a[data-view]')];
const views = new Set(links.map(a => a.dataset.view));
const shared = ['practice-workspace', 'audio-heading'];
const audio = main.querySelector('.studio');
function currentView(){ const id = location.hash.slice(1); return views.has(id) ? id : 'home'; }
function render(){
  const view = currentView();
  const hasPractice = ['practice-workspace','listening','learning-path'].includes(view);
  const recording = !document.getElementById('stop').disabled;
  for (const section of sections) section.hidden = !(section.id === view || (hasPractice && section.id === shared[0]) || ((hasPractice || recording) && section === audio));
  for (const link of links) { if(link.dataset.view === view) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current'); }
  if (['phonetics','shadowing','teacher-panel'].includes(view)) document.getElementById(view).querySelector('details').open = true;
}
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0);});
new MutationObserver(render).observe(document.getElementById('stop'),{attributes:true,attributeFilter:['disabled']});
render();
