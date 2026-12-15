// Visual-only controller. No audio, storage writes, inference or learning-state changes.
const root=document.getElementById('ell-cinematic');
if(root){
 const reduced=matchMedia('(prefers-reduced-motion: reduce)'),toggle=document.getElementById('motion-toggle'),steps=[...root.querySelectorAll('[data-ell-step]')],panels=[...root.querySelectorAll('[data-ell-shot]')],jumps=[...root.querySelectorAll('[data-ell-jump]')],range=document.getElementById('ell-story-range'),play=document.getElementById('ell-story-play'),follow=document.getElementById('ell-story-follow'),screen=document.getElementById('ell-story-svg');
 const chapters=[{"tag":"ARTICULATION","label":"Conceptual side-view of the tongue near the front teeth and outgoing airflow."},{"tag":"VOICING","label":"Two idealised signal sketches: aperiodic friction and friction with periodic voicing."},{"tag":"VOWEL QUALITY","label":"Two schematic vowel positions, with /iː/ higher and more peripheral than /ɪ/ in a conventional teaching chart."},{"tag":"WORD STRESS","label":"Two pairs of syllable blocks, first and second syllable prominence respectively."},{"tag":"SHADOWING","label":"Reference and learner signal sketches connected by a cycle of listening and reflection."}];
 let mode=reduced.matches?'manual':'scroll',position=0,frame=0,queued=false,start=0,last=-1,visible=true;
 const clamp=x=>Math.max(0,Math.min(1,x)),ease=x=>{x=clamp(x);return x*x*(3-2*x);};
 const paused=()=>reduced.matches||toggle.getAttribute('aria-pressed')==='false';
 function labels(){play.textContent=mode==='film'?'Pause film':'Play film';play.disabled=paused();follow.disabled=paused();follow.setAttribute('aria-pressed',String(mode==='scroll'));follow.textContent=mode==='scroll'?'Following scroll':'Follow scroll';}
 function paint(t){
 position=Math.max(0,Math.min(40,t));const chapter=Math.min(4,Math.floor(position/8)),p=position/8-chapter,mix=chapter&&!paused()?ease(p/.17):1;
 panels.forEach((g,i)=>{const current=i===chapter,outgoing=i===chapter-1;g.style.opacity=String(current?mix:outgoing?1-mix:0);const phase=current?p:1;g.style.transform=paused()?'none':'translate('+((phase-.5)*8).toFixed(2)+'px,'+((.5-phase)*4).toFixed(2)+'px) scale('+(1+.055*phase).toFixed(3)+')';g.querySelectorAll('[data-ell-depth]').forEach((l,j)=>{const d=paused()?0:(j-1)*(phase-.5)*9;l.style.translate=d.toFixed(2)+'px '+(-d*.45).toFixed(2)+'px';});});
 range.value=String(position);range.setAttribute('aria-valuetext',chapters[chapter].tag+', '+Math.round(position)+' of 40 seconds');document.getElementById('ell-story-progress').style.width=(position/40*100)+'%';
 if(last!==chapter){last=chapter;document.getElementById('ell-scene-count').textContent='0'+(chapter+1)+' / 05';document.getElementById('ell-scene-caption').textContent=chapters[chapter].tag;screen.setAttribute('aria-label',chapters[chapter].label);jumps.forEach((b,i)=>{if(i===chapter)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});}}
 function stop(next){if(frame)cancelAnimationFrame(frame);frame=0;mode=next;labels();}
 function scroll(){queued=false;if(paused()||document.hidden)return;
 if(mode==='scroll'&&!root.closest('[hidden]')){const a=innerHeight*(innerWidth<=820?.83:.55),points=steps.map(s=>{const r=s.getBoundingClientRect();return r.top+r.height*.30;});let p=0;for(let i=0;i<4;i++)if(a>=points[i])p=i+clamp((a-points[i])/Math.max(1,points[i+1]-points[i]));if(a>=points[4])p=4+clamp((a-points[4])/Math.max(1,steps[4].offsetHeight*.5));paint(p*8);}
 for(const svg of document.querySelectorAll('.ell-mini-art')){const r=svg.getBoundingClientRect();if(!r.width||r.bottom<0||r.top>innerHeight)continue;const p=clamp((innerHeight-r.top)/(innerHeight+r.height));svg.querySelectorAll('[data-ell-depth]').forEach((g,j)=>{g.style.translate='0 '+((p-.5)*(j+1)*6).toFixed(2)+'px';});}}
 function queue(){if(!queued){queued=true;requestAnimationFrame(scroll);}}
 function tick(now){if(mode!=='film'||paused()||!visible||document.hidden||root.closest('[hidden]')){stop('manual');return;}paint((now-start)/1000);if(position>=40){stop('manual');return;}frame=requestAnimationFrame(tick);}
 play.addEventListener('click',()=>{if(mode==='film'){stop('manual');return;}if(paused())return;if(position>=40)paint(0);stop('film');start=performance.now()-position*1000;frame=requestAnimationFrame(tick);});
 follow.addEventListener('click',()=>{stop(mode==='scroll'?'manual':'scroll');queue();});range.addEventListener('input',()=>{const t=Number(range.value);stop('manual');paint(t);});jumps.forEach((b,i)=>b.addEventListener('click',()=>{stop('manual');paint(i*8+(i?1.4:0));}));
 window.addEventListener('scroll',queue,{passive:true});window.addEventListener('resize',queue,{passive:true});window.addEventListener('hashchange',()=>{if(mode==='film')stop('manual');queue();});document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='film')stop('manual');});
 if('IntersectionObserver' in window)new IntersectionObserver(es=>{visible=es.some(e=>e.isIntersecting);if(!visible&&mode==='film')stop('manual');}).observe(root.querySelector('.ell-screen'));
 new MutationObserver(()=>{if(paused()&&mode==='film')stop('manual');labels();paint(position);queue();}).observe(toggle,{attributes:true,attributeFilter:['aria-pressed','disabled']});
 reduced.addEventListener?.('change',()=>{if(reduced.matches)stop('manual');labels();paint(position);queue();});
 document.getElementById('ell-story-controls').hidden=false;document.getElementById('ell-chapter-buttons').hidden=false;labels();paint(0);queue();
}
