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
 root.dispatchEvent(new CustomEvent('ell:cinema-frame',{detail:{position,chapter,phase:p,mix}}));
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


// Original cinematic artwork is optional. Failed image loads preserve all original diagrams.
(()=>{
 'use strict';
 const root=document.getElementById('ell-cinematic');
 if(!root)return;
 const toggle=document.getElementById('motion-toggle');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const base=new URL('../../docs/assets/cinematic/',import.meta.url);
 const manifestURL=new URL('assets.json',base);
 const mapping={'learning-path':'learning-path','practice-workspace':'practice','phonetics':'phonetics','listening':'listening','shadowing':'shadowing','certification':'certification','progress-panel':'progress','teacher-panel':'teacher'};
 const names=new Set(['hero',...Object.values(mapping)]);
 const cache=new Map(),plates=[];
 const storySVG=document.getElementById('ell-story-svg');
 let frameData={position:0,chapter:0,phase:0,mix:1},diagramMode=false,heroModel=false,queued=false,enabled=false;
 let photoFrames=[],storyButton,heroButton,storyFrame;
 const paused=()=>reduced.matches||toggle.getAttribute('aria-pressed')==='false';
 const clamp=n=>Math.max(0,Math.min(1,n));
 const safeName=n=>names.has(n)?n:null;
 function getImage(name){
   if(!safeName(name))return Promise.resolve(null);
   if(!cache.has(name)){
     cache.set(name,new Promise(resolve=>{
       const img=new Image();
       img.decoding='async';
       img.onload=()=>resolve(img);
       img.onerror=()=>resolve(null);
       img.src=new URL(name+'.webp',base).href;
     }));
   }
   return cache.get(name);
 }
 function picture(src,cls){
   const img=document.createElement('img');
   img.src=src;img.alt='';img.className=cls;img.width=1439;img.height=810;img.decoding='async';img.draggable=false;
   return img;
 }
 function note(txt){
   const el=document.createElement('span');el.className='ell-art-note';el.textContent=txt;return el;
 }
 function button(txt,cls){
   const el=document.createElement('button');el.type='button';el.className=cls;el.textContent=txt;return el;
 }
 function createPlate(target,fallback,name,kind){
   if(!target||!fallback||!safeName(name))return;
   const box=document.createElement('div');box.className='ell-photo-plate ell-photo-'+kind;
   box.hidden=true;box.setAttribute('aria-hidden','true');
   fallback.after(box);
   let tried=false;
   const load=async()=>{
     if(tried)return;tried=true;
     const original=await getImage(name);
     if(!original)return;
     const image=picture(original.src,'ell-photo-image');
     box.append(image);
     if(kind!=='tile')box.append(note(kind==='hero'?'CONCEPT ART / NOT A MEASUREMENT':'CONCEPT ART / NOT LIVE DATA'));
     box.hidden=false;fallback.hidden=true;
     plates.push({box,image});
     if(kind==='hero'){
       heroButton=button('View acoustic model','ell-photo-switch');
       heroButton.setAttribute('aria-pressed','false');
       heroButton.addEventListener('click',()=>{
         heroModel=!heroModel;box.hidden=heroModel;fallback.hidden=!heroModel;
         heroButton.textContent=heroModel?'View cinematic artwork':'View acoustic model';
         heroButton.setAttribute('aria-pressed',String(heroModel));
         queue();
       });
       const caption=target.querySelector('.scene-note');
       if(caption)caption.after(heroButton);
     }
     queue();
   };
   if('IntersectionObserver' in window){
     const observer=new IntersectionObserver(entries=>{
       if(entries.some(e=>e.isIntersecting)){observer.disconnect();void load();}
     },{rootMargin:'160px'});
     observer.observe(target);
   }else void load();
 }
 function makeStory(){
   if(!storySVG)return;
   storyFrame=document.createElement('div');storyFrame.className='ell-photo-story';
   storySVG.before(storyFrame);storyFrame.append(storySVG);
   // Distinct virtual camera framings of the original generated phonetics illustration.
   const shots=[
     ['phonetics','82% 43%',1.19,7,-4],
     ['phonetics','76% 32%',1.37,-5,4],
     ['phonetics','65% 77%',1.47,6,-3],
     ['listening','73% 52%',1.12,-6,3],
     ['shadowing','55% 48%',1.06,5,0]
   ];
   photoFrames=shots.map(([name,origin,scale,dx,dy],i)=>{
     const box=document.createElement('div');box.className='ell-story-photo';box.hidden=true;box.setAttribute('aria-hidden','true');storyFrame.append(box);
     return {name,origin,scale,dx,dy,box,img:null,ready:false};
   });
   const label=note('AI CONCEPT ART / NOT A TEACHING DIAGRAM');label.classList.add('ell-story-art-note');label.hidden=true;storyFrame.append(label);
   storyButton=button('Show teaching diagram','ell-photo-switch');
   storyButton.hidden=true;storyButton.setAttribute('aria-pressed','false');
   document.getElementById('ell-story-controls').append(storyButton);
   storyButton.addEventListener('click',()=>{
     diagramMode=!diagramMode;storyButton.textContent=diagramMode?'Show cinematic artwork':'Show teaching diagram';
     storyButton.setAttribute('aria-pressed',String(diagramMode));paintStory();
   });
   let started=false;
   const load=()=>{
     if(started)return;started=true;
     // Preload only the three distinct scene images, after the film enters the viewport.
     for(const frame of photoFrames){
       void getImage(frame.name).then(original=>{
         if(!original)return;
         const img=picture(original.src,'ell-story-photo-image');
         img.style.transformOrigin=frame.origin;
         frame.box.append(img);frame.img=img;frame.ready=true;
         storyButton.hidden=false;paintStory();
       });
     }
   };
   if('IntersectionObserver' in window){
     const obs=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){obs.disconnect();load();}},{rootMargin:'200px'});obs.observe(storyFrame);
   }else load();
 }
 function paintStory(){
   if(!storyFrame)return;
   const {chapter,phase,mix}=frameData;
   const current=photoFrames[chapter],previous=photoFrames[chapter-1];
   const usePhoto=!diagramMode&&Boolean(current?.ready);
   // Keep the real teaching diagrams as the fallback. No broken image placeholders.
   storySVG.style.visibility=usePhoto?'hidden':'visible';
   storySVG.setAttribute('aria-hidden',String(usePhoto));
   storyFrame.querySelector('.ell-story-art-note').hidden=!usePhoto;
   photoFrames.forEach((f,i)=>{
     const active=i===chapter,prior=i===chapter-1&&mix<1&&previous?.ready;
     f.box.hidden=!(usePhoto&&f.ready&&(active||prior));
     if(f.box.hidden||!f.img)return;
     f.box.style.opacity=String(active?(prior||previous?.ready?mix:1):1-mix);
     const p=active?clamp(phase):1;
     const s=paused()?f.scale:f.scale+.075*p;
     const dx=paused()?0:f.dx*(p-.5),dy=paused()?0:f.dy*(p-.5);
     f.img.style.transform='translate('+dx.toFixed(2)+'px,'+dy.toFixed(2)+'px) scale('+s.toFixed(3)+')';
   });
 }
 function paintPlates(){
   queued=false;
   const still=paused();
   if(document.hidden)return;
   for(const {box,image} of plates){
     if(box.hidden)continue;
     const r=box.getBoundingClientRect();
     if(!r.width||r.bottom<0||r.top>innerHeight)continue;
     const p=clamp((innerHeight-r.top)/(innerHeight+r.height));
     image.style.transform=still?'none':'translateY('+((p-.5)*8).toFixed(2)+'px) scale('+(1.045+.045*p).toFixed(3)+')';
   }
 }
 function queue(){if(!queued){queued=true;requestAnimationFrame(paintPlates);}}
 root.addEventListener('ell:cinema-frame',e=>{frameData=e.detail;if(enabled)paintStory();});
 async function init(){
   // assets.json is a public inventory, not a remote API or inference service.
   // Missing assets leave the original application usable.
   try{
     const response=await fetch(manifestURL,{cache:'no-cache'});
     if(!response.ok)return;
     const manifest=await response.json();
     if(manifest.version!==1||!Array.isArray(manifest.files)||!Array.from(names).every(n=>manifest.files.includes(n+'.webp')))return;
   }catch{return;}
   enabled=true;
   const stage=document.querySelector('.visual-stage');
   createPlate(stage,document.getElementById('sound-scene'),'hero','hero');
   for(const tile of document.querySelectorAll('.module-tile')){
     const id=tile.getAttribute('href')?.slice(1),art=tile.querySelector('.ell-tile-art');
     if(art)createPlate(art,art.querySelector('svg'),mapping[id],'tile');
   }
   for(const [id,name] of Object.entries(mapping)){
     const banner=document.getElementById(id)?.querySelector('.ell-view-banner');
     if(banner)createPlate(banner,banner.querySelector('svg'),name,'banner');
   }
   makeStory();
   addEventListener('scroll',queue,{passive:true});addEventListener('resize',queue,{passive:true});
   addEventListener('hashchange',queue);document.addEventListener('visibilitychange',queue);
   new MutationObserver(()=>{paintStory();queue();}).observe(toggle,{attributes:true,attributeFilter:['aria-pressed']});
   reduced.addEventListener?.('change',()=>{paintStory();queue();});
   queue();
 }
 void init();
})();
