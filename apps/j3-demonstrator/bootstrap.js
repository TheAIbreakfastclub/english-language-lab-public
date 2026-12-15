// Independent startup: a failed module must never leave the interface silent.
const status = document.getElementById('startup-status');
function report(name,error){console.error(name,error); status.hidden=false;status.textContent=name+' could not initialize. Reload the page. Other available modules can still be used.';}
try { await import('./workspace.js?v=rc23cine'); } catch(error){report('Navigation',error);}
void import('./main.js?v=rc23').catch(error=>{report('Practice engine',error);document.getElementById('phase').textContent='Practice could not initialize. Reload the page.';});
void import('./teacher.js').catch(error=>report('Teacher Studio',error));
