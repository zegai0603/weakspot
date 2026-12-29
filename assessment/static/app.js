'use strict';
const $ = id => document.getElementById(id);
const COMMON_IMPORTS = '# Common Python standard library\nimport math\nimport statistics\nimport random\nimport collections\nimport heapq\nimport bisect\nimport itertools\nimport functools\nimport typing\nfrom collections import Counter, defaultdict, deque\nfrom heapq import heappush, heappop, heapify, nlargest, nsmallest\nfrom bisect import bisect_left, bisect_right, insort\nfrom functools import cache, lru_cache, reduce\nfrom itertools import accumulate, chain, combinations, permutations, product\nfrom typing import List, Tuple, Dict, Set, Optional, Iterable\n\n';
let paper, state, key, active = 0, running = false, saving = false, responding = false, loading = false;
const outputs = new Map();
const editor = createCodeEditor($('editorHost'), () => {if(!loading) capture();});
const params = new URLSearchParams(location.search);
const paperId = params.get('paper');
function durationSeconds(){return (state&&state.durationMinutes!=null?state.durationMinutes:paper.durationMinutes)*60;}
function chosenMinutes(){const v=$('timing').value;if(v!=='custom')return Number(v);const m=Math.round(Number($('customMinutes').value));return m>=1&&m<=600?m:null;}
function timingLabel(){const m=chosenMinutes();$('start').disabled=m===null;$('customMinutes').hidden=$('timing').value!=='custom';$('start').textContent=m===null?'Enter 1 to 600 minutes':'Start';$('rules').textContent=(m===0?'There is no time limit, the clock only shows how long you took. ':'The clock keeps running even if you reload, and the paper submits itself at zero. ')+'Your drafts are saved in this browser. Your code runs directly on this computer, not in a sandbox.';}
function setupTiming(){const d=paper.durationMinutes,opts=[[d,d?d+' min, as set':'Untimed, as set']];for(const m of [30,45,60,75,90,120])if(m!==d)opts.push([m,m+' min']);if(d){opts.push([Math.round(d*1.5),Math.round(d*1.5)+' min, half as long again']);opts.push([0,'Untimed'])}opts.push(['custom','Other…']);$('timing').replaceChildren(...opts.map(([v,t])=>new Option(t,v)));$('timing').onchange=$('customMinutes').oninput=timingLabel;timingLabel();}
function activeSeconds(){if(!state.startedAt)return 0;const end=state.pausedAt||state.endedAt||Date.now();return Math.max(0,Math.floor((end-state.startedAt-(state.pausedTotal||0))/1000));} function lapSeconds(){if(!state.startedAt)return 0;const end=state.pausedAt||state.endedAt||Date.now();const paused=state.lapAt?(state.lapPaused||0):(state.pausedTotal||0);return Math.max(0,Math.floor((end-(state.lapAt||state.startedAt)-paused)/1000));} function newLap(){const now=Date.now();if(state.pausedAt){state.pausedTotal=(state.pausedTotal||0)+now-state.pausedAt;state.pausedAt=null;}state.lapAt=now;state.lapPaused=0;} const clock=t=>`${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;
function answerFor(problem){return {problemId:problem.id,code:problem.kind==='code'?COMMON_IMPORTS+problem.starter:'',written:'',notes:'',cases:'[\n'+(problem.cases||[]).map(c=>'  '+JSON.stringify(c)).join(',\n')+'\n]'};} // one case per line
function persist(){try{localStorage.setItem(key,JSON.stringify(state));$('save').textContent='Draft saved';}catch{$('save').textContent='Draft not saved. Download a copy.';}}
function capture(){if(!state||loading||state.endedAt)return;const answer=state.answers[active];if(answer.committedAt)return;Object.assign(answer,{code:editor.value,written:$('written').value,notes:$('explanation').value,cases:$('cases').value});persist();}
function locked(){return !state.startedAt||!!state.endedAt||!!state.answers[active].committedAt;}
function panel(name){document.querySelectorAll('[data-panel]').forEach(b=>{const selected=b.dataset.panel===name;b.setAttribute('aria-selected',String(selected));$(b.dataset.panel).hidden=!selected;});}
function controls(){
 const readOnly=locked(), coding=paper.problems[active].kind==='code';
 editor.lock(readOnly);for(const id of ['cases','explanation','written'])$(id).readOnly=readOnly;
 for(const id of ['run','runCustom','runAll','imports']){$(id).disabled=readOnly||running;$(id).hidden=!coding;}
 $('submit').disabled=!state.startedAt||!!state.endedAt;
 $('reviewButton').hidden=!state.endedAt;
 $('respond').hidden=paper.delivery!=='interactive';$('respond').disabled=readOnly||responding;
 $('status').textContent=state.endedAt?'Submitted':state.answers[active].committedAt?'Response sent':state.pausedAt?'Paused':'';
}
function showProblem(index){
 loading=true;active=index;const problem=paper.problems[index],answer=state.answers[index],coding=problem.kind==='code';
 $('problem').replaceChildren();const meta=el('p','kicker',metaText(problem.meta||`Question ${index+1}`)),title=el('h1','',problem.title);
 const body=document.createElement('div');body.innerHTML=problem.body;
 // Papers are locally authored. Restrict rich statements to prose/code/table markup.
 const allowed=new Set(['P','BR','STRONG','EM','CODE','PRE','UL','OL','LI','H2','H3','TABLE','THEAD','TBODY','TR','TD','TH','SUP','SUB']);
 for(const node of [...body.querySelectorAll('*')].reverse()){if(!allowed.has(node.tagName)){node.replaceWith(document.createTextNode(node.textContent));}else for(const attribute of [...node.attributes])node.removeAttribute(attribute.name);}
 $('problem').append(meta,title,body);$('problem').scrollTop=0;
 editor.load(problem.id,answer.code,answer.code.startsWith(COMMON_IMPORTS)?COMMON_IMPORTS.length:0);$('written').value=answer.written||'';$('explanation').value=answer.notes||'';$('cases').value=answer.cases||'[]';
 $('editorHost').hidden=!coding;$('written').hidden=coding;$('filename').textContent=coding?'solution.py':'Your answer';$('language').textContent=coding?'Python 3, standard library':'';$('desk').classList.toggle('is-written',!coding);
 for(const b of document.querySelectorAll('[data-panel]'))b.hidden=!coding&&b.dataset.panel!=='notes';
 $('casesLabel').textContent=problem.className?'As JSON: “args” holds the constructor inputs, then the list of calls. “expected” holds one result per call.':'As JSON: “args” holds the inputs in order. “expected” is what your function should return.';
 $('explanationLabel').textContent=coding?'Why it works, what it costs in time and space, and what you tested':'Any assumptions you made, or anything else Claude should know when marking';
 panel(coding?'results':'notes');showOutput(outputs.get(problem.id)||'Nothing has run yet. “Run examples” shows what your code returned. “Run all tests” also runs the hidden tests, but only shows pass or fail.');
 document.querySelectorAll('[data-problem]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.problem===index)));
 loading=false;controls();
}
const metaText=text=>text.replace(' · live rubric','').replace('expected ','about ');
function showOutput(text){$('output').replaceChildren(...text.split('\n').map(line=>el('span',/: PASS$/.test(line)?'pass':/: (FAIL|ERROR)$/.test(line)?'fail':'',line+'\n')));}
function navigation(){
 $('problemNav').hidden=paper.problems.length<2&&paper.delivery!=='interactive';
 $('problemNav').replaceChildren();paper.problems.forEach((p,index)=>{const button=document.createElement('button');button.dataset.problem=index;button.append(el('span','rank',String(index+1)),p.title);button.onclick=()=>{capture();editor.save(paper.problems[active].id);showProblem(index);};$('problemNav').append(button);});
}
async function api(path,payload,retried){const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Assessment-Token':window.assessmentToken},body:JSON.stringify(payload)});const result=await response.json();
 if(response.status===403&&!retried){const token=((await (await fetch('/?paper='+encodeURIComponent(paper.id))).text()).match(/assessmentToken="([^"]+)"/)||[])[1];if(token&&token!==window.assessmentToken){window.assessmentToken=token;return api(path,payload,true);}} // the server was restarted: pick up its new token once
 if(!response.ok)throw Error(result.error||'Request failed');return result;}
async function run(custom,all){
 if(running||locked()||paper.problems[active].kind!=='code')return;tick();if(locked())return;capture();const index=active,id=paper.problems[index].id;running=true;controls();panel('results');outputs.set(id,'Running…');showOutput('Running…');
 try{const payload={paper:paper.id,problem:index,code:state.answers[index].code};if(custom)payload.cases=JSON.parse(state.answers[index].cases);if(all)payload.all=true;outputs.set(id,(await api('/run',payload)).output);}
 catch(error){outputs.set(id,'Could not run: '+error.message);}
 finally{running=false;if(active===index)showOutput(outputs.get(id));controls();}
}
function snapshot(){const elapsed=state.startedAt?Math.max(0,Math.round(((state.endedAt||Date.now())-state.startedAt)/1000)):0;return {...state,paper:structuredClone(paper),timeUsedSeconds:durationSeconds()?Math.min(durationSeconds(),activeSeconds()):activeSeconds(),wallSeconds:elapsed};}
function download(){capture();const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot(),null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download=`${paper.id}-${state.id}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function saveSubmission(){if(saving)return;saving=true;try{const result=await api('/submit',snapshot());state.savedPath=result.path;persist();showSaved();await loadReview();}catch(error){$('completionTitle').textContent='Not saved yet';$('scoreSummary').textContent='';$('receipt').textContent='Your answers are still in this browser and it will keep trying to save them. Download a copy to be safe. '+error.message;}finally{saving=false;}}
function showSaved(){$('completionTitle').textContent='Submitted';$('receipt').textContent='Saved to '+state.savedPath.split('/').slice(-3).join('/');
 $('nextStep').replaceChildren('Next, get it marked. Claude checks your reasoning, fixes your code and updates your weak spots.',copyButton('Copy grading prompt',`Grade my attempt: assessment/submissions/${state.id}.json. Write the corrections to assessment/corrections/${state.id}.json and update WEAK_SPOTS.md.`));}
async function openFixes(){
 $('fixesList').replaceChildren();$('fixes').showModal();
 try{
  const [fixes,spots]=await Promise.all([get('/corrections?id='+encodeURIComponent(paper.id)),get('/weak-spots')]);
  const shown=paper.problems.filter(p=>fixes[p.id]);
  if(!shown.length){$('fixesList').textContent='No corrections for this paper yet. They will show up here after Claude marks a question you got wrong.';return;}
  $('fixesList').replaceChildren(spotsFrom(spots,paper.id)||'',...shown.map(problem=>el('section','',el('h2','',problem.title),correctionBox(problem.kind,fixes[problem.id]))));
 }catch(error){$('fixesList').textContent='Could not load the corrections. '+error.message;}
}
let reviewing=false;
const testRow=test=>el('details','test '+(test.status==='PASS'?'pass':'fail'),el('summary','',el('span','verdict',{PASS:'Pass',FAIL:'Fail'}[test.status]||'Error'),`${test.name}${test.hidden?' (hidden)':''}`),
 el('pre','',`Input:    ${test.input}\nExpected: ${test.expected}\nReturned: ${test.actual??'nothing'}${test.inputModified?'\nYour code changed its input.':''}${test.error?'\n\n'+test.error.trim():''}${test.elapsedMs!==undefined?`\n\n${test.elapsedMs} ms`:''}`));
function renderReview(review){
 const tested=review.questions.filter(q=>!q.pending),grade=review.fullGrade;
 $('scoreSummary').textContent=review.maxScore?`${review.score} of ${review.maxScore} points from the tests`:'No score from the tests for this paper. Claude marks it.';
 $('reviewSummary').replaceChildren(...review.maxScore?[el('strong','score',String(review.score)),` of ${review.maxScore} points from the tests`]:[],
  el('span','hint',grade?`Full mark: ${grade.score} of ${grade.maxScore||100}${grade.readinessBand?', '+grade.readinessBand:''}.`:tested.length?'This score is only from the tests. Claude marks the reasoning, cost and explanation.':'Claude marks this paper.'));
 $('reviewQuestions').replaceChildren();
 for(const question of review.questions){
  const section=el('section','',el('h2','',question.title));
  if(question.pending)section.append(el('p','hint',question.kind==='written'?'Written answer, marked by Claude.':question.message));
  else section.append(el('p','hint',`${question.passed} of ${question.total} tests passed, ${question.score} of ${Math.round(question.maxScore*100)/100} points`));
  const fix=(review.corrections||{})[question.id];
  if(fix)section.append(correctionBox(question.kind,fix));
  const failed=(question.cases||[]).filter(t=>t.status!=='PASS'),passed=(question.cases||[]).filter(t=>t.status==='PASS');
  if(failed.length)section.append(el('h3','',failed.length===1?'The test that failed':'Tests that failed'),...failed.map(testRow));
  if(passed.length)section.append(el('details','passed',el('summary','',passed.length===1?'1 test passed':`${passed.length} tests passed`),...passed.map(testRow)));
  $('reviewQuestions').append(section);
 }
}
async function loadReview(){
 if(!state.endedAt||!state.savedPath||reviewing)return;
 reviewing=true;$('scoreSummary').textContent=$('reviewSummary').textContent='Running the examples and hidden tests on your answers…';
 try{const review=await api('/review',{id:state.id});state.review=review;persist();renderReview(review);
  if(Object.keys(review.corrections||{}).length)$('reviewQuestions').prepend(spotsFrom(await get('/weak-spots'),paper.id)||'');}
 catch(error){if(state.review)return renderReview(state.review);  // keep the score already saved
  $('scoreSummary').textContent='No score yet.';$('reviewSummary').textContent='The tests could not run. '+error.message+' Open Results again to retry.';}
 finally{reviewing=false;}
}
function openReview(){if(!state.endedAt)return;$('complete').close();$('review').showModal();if(state.review)renderReview(state.review);else if(!state.savedPath)$('reviewSummary').textContent='Saving your answers before running the tests…';loadReview();}
function finish(reason){if(state.endedAt)return;capture();if(state.pausedAt){state.pausedTotal=(state.pausedTotal||0)+Date.now()-state.pausedAt;state.pausedAt=null;}state.endedAt=reason==='time expired'?state.startedAt+(state.pausedTotal||0)+durationSeconds()*1000:Date.now();state.reason=reason;persist();controls();$('confirm').close();$('complete').showModal();saveSubmission();}
// Hidden while a submitted attempt is still being saved, because clearing it then would lose it.
function startAgain(){if(!confirm(state.savedPath?'Start this paper again? Your submitted attempt stays saved.':'Start this paper again? Your answers have not been submitted, so they will be lost.'))return;const url=new URL(location);url.searchParams.set('fresh','1');location.assign(url);}
function tick(){if(!state)return;const duration=durationSeconds();const remaining=state.startedAt?Math.max(0,duration-activeSeconds()):duration;$('timer').textContent=duration?`${String(Math.floor(remaining/60)).padStart(2,'0')}:${String(remaining%60).padStart(2,'0')}`:clock(lapSeconds());$('timer').ariaLabel=duration?'Time left':paper.delivery==='interactive'?'Time on this question':'Time so far';const live=!!state.startedAt&&!state.endedAt;$('pauseTimer').hidden=$('resetTimer').hidden=!live;$('startAgain').hidden=!live&&!state.savedPath;$('startAgainDone').hidden=!state.savedPath;$('pauseTimer').textContent=state.pausedAt?'Resume':'Pause';$('timer').classList.toggle('urgent',duration>0&&remaining<=300);if(duration&&state.startedAt&&!state.endedAt&&remaining===0)finish('time expired');}
async function respond(){
 if(locked()||responding)return;capture();const index=active;state.answers[index].secondsOnQuestion=lapSeconds();responding=true;controls();
 try{await api('/response',{...snapshot(),responseIndex:index,responseAt:Date.now()});state.answers[index].committedAt=Date.now();persist();$('notice').textContent='Response sent. Tell Claude to continue.';}
 catch(error){$('notice').textContent='Could not send: '+error.message;}
 finally{responding=false;controls();}
}
async function refreshQuestions(){
 if(!paper||paper.delivery!=='interactive'||state.endedAt)return;
 try{const next=await get('/paper?id='+encodeURIComponent(paper.id));
 if(next.problems.length>paper.problems.length&&paper.problems.every((p,i)=>JSON.stringify(p)===JSON.stringify(next.problems[i]))){capture();editor.save(paper.problems[active].id);const oldCount=paper.problems.length;paper=next;for(const p of paper.problems.slice(oldCount))state.answers.push(answerFor(p));newLap();persist();navigation();showProblem(oldCount);$('notice').textContent='A new question arrived.';}}
 catch{$('notice').textContent='Lost the connection to the server. Retrying…';}
}
async function init(){
 paper=await get('/paper?id='+encodeURIComponent(paperId));key=storageKey(paper.id);
 const url=new URL(location);if(url.searchParams.delete('fresh'),url.search!==location.search){try{localStorage.removeItem(key);}catch{}history.replaceState(null,'',url);} // ?fresh=1 discards this browser's attempt (the Start again button)
 try{state=JSON.parse(localStorage.getItem(key));}catch{}
 if(state && (!Array.isArray(state.answers)||state.answers.length>paper.problems.length))throw Error('Saved attempt does not match this paper. Keep the original paper unchanged and create a new paper ID.');
 if(!state)state={id:crypto.randomUUID(),assessment:paper.title,paperId:paper.id,startedAt:null,endedAt:null,reason:null,answers:paper.problems.map(answerFor)};
 while(state.answers.length<paper.problems.length)state.answers.push(answerFor(paper.problems[state.answers.length]));
 state.answers.forEach((a,i)=>{if(!a.problemId)a.problemId=paper.problems[i].id;});
 const {stage,topic}=paperName(paper.title);document.title=`${topic} · ${document.title||''}`;$('welcomeStage').textContent=stage;$('paperTitle').textContent=$('welcomeTitle').textContent=topic;
 const count=paper.problems.length;$('shape').textContent=paper.delivery==='interactive'?'Questions arrive one at a time. Send each response, then tell Claude to continue.':count===1?'One question.':`${count} questions, in any order.`;
 $('instructions').textContent=paper.instructions;$('scoring').textContent=paper.scoring;
 setupTiming();
 navigation();showProblem(0);tick();if(!state.startedAt)$('welcome').showModal();
 if(state.endedAt){if(!$('complete').open)$('complete').showModal();if(state.savedPath){showSaved();loadReview();}else saveSubmission();}
 setInterval(tick,250);setInterval(()=>{if(state.endedAt&&!state.savedPath)saveSubmission();refreshQuestions();},5000);
}
for(const id of ['cases','explanation','written'])$(id).addEventListener('input',capture); $('pauseTimer').onclick=()=>{if(state.pausedAt){const gap=Date.now()-state.pausedAt;state.pausedTotal=(state.pausedTotal||0)+gap;state.lapPaused=(state.lapPaused||0)+gap;state.pausedAt=null;}else state.pausedAt=Date.now();persist();controls();tick();}; $('resetTimer').onclick=()=>{if(durationSeconds()){if(!confirm('Restart the clock from the full time? Your code will not change.'))return;state.startedAt=Date.now();state.pausedTotal=0;state.pausedAt=null;}newLap();persist();controls();tick();};
document.querySelectorAll('[data-panel]').forEach(b=>b.onclick=()=>panel(b.dataset.panel));
$('run').onclick=()=>run(false);$('runCustom').onclick=()=>run(true);$('runAll').onclick=()=>run(false,true);$('download').onclick=download;$('backup').onclick=download;$('startAgain').onclick=$('startAgainDone').onclick=startAgain;$('respond').onclick=respond;
$('imports').onclick=()=>{if(!locked()){const missing=COMMON_IMPORTS.split('\n').filter(line=>(line.startsWith('import ')||line.startsWith('from '))&&!editor.value.split('\n').some(existing=>existing.trim()===line));if(missing.length)editor.prepend(missing.join('\n')+'\n\n');editor.focus();}};
$('start').onclick=()=>{const m=chosenMinutes();if(m===null)return;state.durationMinutes=m;state.startedAt=Date.now();state.lapAt=state.startedAt;state.lapPaused=0;persist();$('welcome').close();controls();tick();paper.problems[active].kind==='code'?editor.focus():$('written').focus({preventScroll:true});};
$('submit').onclick=()=>$('confirm').showModal();$('cancelSubmit').onclick=()=>$('confirm').close();$('finish').onclick=()=>finish('submitted');$('closeComplete').onclick=openReview;$('reviewButton').onclick=openReview;$('fixesButton').onclick=openFixes;$('closeFixes').onclick=()=>$('fixes').close();$('closeReview').onclick=()=>$('review').close();$('welcome').addEventListener('cancel',e=>e.preventDefault());
document.addEventListener('keydown',event=>{if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();if(state)run(false);}});
window.addEventListener('pagehide',capture);document.addEventListener('visibilitychange',tick);
init().catch(error=>{document.body.classList.add('broken');$('problem').replaceChildren(el('h1','','Could not open this paper'),el('p','',error.message),link('/?view=papers','button','Choose another paper'));});
