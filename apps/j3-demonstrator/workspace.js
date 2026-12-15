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
  const bg=ctx.createRadialGradient(W*.61,H*.35,0,W*.5,H*.5,W*.75);
  bg.addColorStop(0,'#2c5960');bg.addColorStop(.55,'#132f43');bg.addColorStop(1,'#081622');ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
  const a=angle+.12*Math.sin(t*.30),c=Math.cos(a),s=Math.sin(a),ct=Math.cos(.63),st=Math.sin(.63);
  function project(x,y,z){const X=x*c-z*s,Z=x*s+z*c,Y=y*ct-Z*st,D=y*st+Z*ct,scale=650/(780+D);return [W*.5+X*scale,H*.51-Y*scale];}
  function path(points){ctx.beginPath();points.forEach((p,i)=>{const q=project(...p);if(i===0)ctx.moveTo(...q);else ctx.lineTo(...q)});}
  function line(points,color,width){path(points);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();}
  for(let z=-210;z<=210;z+=30)line([[-325,-112,z],[325,-112,z]],'#82b6bb22',1);
  for(let x=-325;x<=325;x+=35)line([[x,-112,-210],[x,-112,210]],'#82b6bb22',1);
  for(let z=-150;z<=150;z+=50){const p=project(0,-112,z);ctx.beginPath();ctx.ellipse(p[0],p[1],115,18,0,0,Math.PI*2);ctx.strokeStyle='#93c4bd15';ctx.stroke();}
  function height(x,z){const env=Math.exp(-Math.pow(x/235,2)-Math.pow(z/180,2));return env*(83*Math.sin(x*.027-t+z*.017)+28*Math.sin(x*.062+t*.64-z*.009));}
  const mesh=[];
  for(let k=0;k<=24;k++){const z=-180+k*15;const pts=[];for(let j=0;j<=80;j++){const x=-310+j*620/80;pts.push([x,height(x,z),z]);}mesh.push(pts);}
  // Translucent surface strips, with highlighted ridges and depth fading.
  for(let k=mesh.length-2;k>=0;k--){const pts=mesh[k].concat([...mesh[k+1]].reverse());path(pts);ctx.closePath();ctx.fillStyle=k%4===0?'#84dbc918':'#76b8b510';ctx.fill();}
  for(let k=mesh.length-1;k>=0;k--){const bright=k%4===0;ctx.shadowColor=bright?'#9fe0cd':'transparent';ctx.shadowBlur=bright?8:0;line(mesh[k],bright?'#c2f0db':'#76b8b48c',bright?2.3:1.05);}
  ctx.shadowBlur=0;
  const trace=[];for(let j=0;j<=100;j++){const x=-310+j*620/100;trace.push([x,height(x,0)+5,0]);}
  ctx.shadowColor='#efcc93';ctx.shadowBlur=13;line(trace,'#f3d9a1',3);ctx.shadowBlur=0;
  ctx.font='600 12px monospace';ctx.fillStyle='#bad6d3';ctx.fillText('ELL / SIGNAL SPACE',24,30);
  ctx.fillStyle='#e7c58c';ctx.fillText('CONCEPTUAL WAVE FIELD',24,H-25);
  ctx.textAlign='right';ctx.fillStyle='#8eb1bb';ctx.fillText('01 / ACOUSTICS',W-24,H-25);ctx.textAlign='left';
}
let lastFrame=0,sceneVisible=true;
function tick(ms){if(ms-lastFrame>32){draw(ms*.002);lastFrame=ms;}frame=requestAnimationFrame(tick);}
function sync(){cancelAnimationFrame(frame);frame=0;const active=enabled&&!reduced.matches&&!!ctx;toggle.textContent=active?'Pause animation':'Play animation';toggle.setAttribute('aria-pressed',String(active));toggle.disabled=reduced.matches||!ctx;if(active&&sceneVisible&&!document.hidden&&currentView()==='home')frame=requestAnimationFrame(tick);else draw(0);}
toggle.addEventListener('click',()=>{enabled=!enabled;try{localStorage.setItem('ell:motion',enabled?'on':'off')}catch{}sync()});
canvas.addEventListener('pointermove',e=>{if(!enabled||reduced.matches)return;const r=canvas.getBoundingClientRect();angle=-.5+(e.clientX-r.left)/r.width*.8;});
if('IntersectionObserver' in window)new IntersectionObserver(es=>{sceneVisible=es.some(e=>e.isIntersecting);sync();}).observe(canvas);
window.addEventListener('hashchange',sync);document.addEventListener('visibilitychange',sync);if(reduced.addEventListener)reduced.addEventListener('change',sync);sync();
