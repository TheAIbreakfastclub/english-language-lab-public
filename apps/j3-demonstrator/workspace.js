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
let previousView = currentView();
window.addEventListener('hashchange',()=>{
  const next = currentView();
  if (next !== previousView && !window.dispatchEvent(new CustomEvent('ell:before-view',{cancelable:true}))) {
    history.replaceState(null,'','#'+previousView);
    return;
  }
  previousView=next;
  render();
  const notice=document.getElementById('startup-status');
  if(notice && notice.textContent.startsWith('Finish or cancel'))notice.hidden=true;
  window.scrollTo(0,0);
});
new MutationObserver(render).observe(document.getElementById('stop'),{attributes:true,attributeFilter:['disabled']});
render();

// Projected 3D surface, decorative and independent of audio capture.
const canvas = document.getElementById('sound-scene');
const ctx = canvas.getContext('2d');
const toggle = document.getElementById('motion-toggle');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let enabled = true, frame = 0, angle = -0.5;
try { enabled = localStorage.getItem('ell:motion') !== 'off'; } catch {}
function draw(t) {
  if (!ctx) return;
  const W=canvas.width,H=canvas.height;
  ctx.clearRect(0,0,W,H);
  const bg=ctx.createRadialGradient(W*.5,H*.42,0,W*.5,H*.45,W*.65);
  bg.addColorStop(0,'#274b65');bg.addColorStop(1,'#0e2035');ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
  function project(x,y,z){const a=angle, X=x*Math.cos(a)-z*Math.sin(a),Z=x*Math.sin(a)+z*Math.cos(a);const Y=y*Math.cos(.53)-Z*Math.sin(.53),D=y*Math.sin(.53)+Z*Math.cos(.53);const s=560/(680+D);return [W*.5+X*s,H*.48-Y*s];}
  function line(points,color,width){ctx.beginPath();points.forEach((p,i)=>{const [x,y]=project(...p);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)});ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();}
  for(let z=-180;z<=180;z+=30)line([[-300,-105,z],[300,-105,z]],'#64839b35',1);
  for(let x=-300;x<=300;x+=30)line([[x,-105,-180],[x,-105,180]],'#64839b35',1);
  for(let k=0;k<23;k++){const z=-165+k*15;const points=[];for(let j=0;j<=96;j++){const x=-295+j*590/96;const env=Math.exp(-Math.pow(x/210,2));const y=env*(75*Math.sin(x*.035-t+z*.013)+22*Math.sin(x*.077+t*.7))*Math.exp(-Math.pow(z/180,2));points.push([x,y,z]);}line(points,k%5===0?'#ffb4c7b0':'#bdf796'+(k>14?'d0':'70'),k%5===0?2.2:1.4);}
  ctx.fillStyle='#b8cede';ctx.font='13px monospace';ctx.fillText('ELL / SIGNAL SPACE',23,30);ctx.fillText('TIME   ×   AMPLITUDE',23,H-23);
}
let lastFrame=0;
function tick(ms){if(ms-lastFrame>32){draw(ms*.002);lastFrame=ms;}frame=requestAnimationFrame(tick);}
function sync(){cancelAnimationFrame(frame);frame=0;const active=enabled&&!reduced.matches&&!!ctx;toggle.textContent=active?'Pause animation':'Play animation';toggle.setAttribute('aria-pressed',String(active));toggle.disabled=reduced.matches||!ctx;if(active&&!document.hidden&&currentView()==='home')frame=requestAnimationFrame(tick);else draw(0);}
toggle.addEventListener('click',()=>{enabled=!enabled;try{localStorage.setItem('ell:motion',enabled?'on':'off')}catch{}sync()});
canvas.addEventListener('pointermove',e=>{if(!enabled||reduced.matches)return;const r=canvas.getBoundingClientRect();angle=-.5+(e.clientX-r.left)/r.width*.8;});
window.addEventListener('hashchange',sync);document.addEventListener('visibilitychange',sync);if(reduced.addEventListener)reduced.addEventListener('change',sync);sync();
