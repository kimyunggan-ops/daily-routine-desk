'use strict';
const $=id=>document.getElementById(id);
const cloud=window.supabase.createClient('https://ybnxoaxmgnskxvexcnpb.supabase.co','sb_publishable_9YJJ2BQcnXyldZzNlNQmGA_pIZWZLNK');
const table='personal_hub_entries';
let user=null, rows=[], editing=null, currentWord=null, busy=false;
const dateKey=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const num=(v,max)=>{if(v===null||v===''||v===undefined)return null;if(typeof v!=='number'&&typeof v!=='string')throw Error('숫자 형식 오류');const n=Number(v);if(!Number.isFinite(n)||n<0||n>max)throw Error('수치 범위 오류');return n};
const text=(v,max)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw Error('텍스트 형식 오류');return v.trim()};
const status=s=>$('status').textContent=s;
const entries=k=>rows.filter(r=>r.kind===k);
const getDate=id=>{const d=$(id).value;if(!validDate(d))throw Error('날짜를 확인하세요');return d};
const dates=(n)=>Array.from({length:n},(_,i)=>{const d=new Date();d.setDate(d.getDate()-(n-1-i));return dateKey(d)});
function el(tag,txt,cls){const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e}
function button(label,fn){const e=el('button',label);e.type='button';e.onclick=()=>run(fn);return e}
function metric(name,value,goal){const e=el('div',undefined,'metric');e.append(el('small',name),el('b',value));if(goal!=null){const bar=el('div',undefined,'bar'),fill=el('i');fill.style.width=Math.min(100,Math.max(0,goal))+'%';bar.append(fill);e.append(bar)}return e}
function sum(list,key){const known=list.filter(r=>typeof r.payload[key]==='number');return known.length?Math.round(known.reduce((a,r)=>a+r.payload[key],0)*10)/10:null}
const show=v=>v==null?'—':String(v);
function nutritionPayload(p){if(!validDate(p.date))throw Error('식단 날짜 오류');if(!['estimated','recorded','unknown'].includes(p.estimate))throw Error('기록 구분 오류');return {date:p.date,food:text(p.food,300),kcal:num(p.kcal,20000),carbs:num(p.carbs,2000),protein:num(p.protein,2000),fat:num(p.fat,2000),estimate:p.estimate}}
function healthPayload(p){if(!validDate(p.date))throw Error('건강 날짜 오류');return {date:p.date,steps:num(p.steps,200000),distanceKm:num(p.distanceKm,500),sleepMinutes:num(p.sleepMinutes,1440),weightKg:num(p.weightKg,500),source:'health_connect_import'}}
async function load(){const {data:{user:u},error}=await cloud.auth.getUser();if(error||!u){user=null;rows=[];$('app').classList.add('hide');status('Daily Routine에서 로그인한 뒤 다시 열어 주세요.');return}user=u;let all=[];for(let from=0;;from+=500){const {data,error}=await cloud.from(table).select('kind,entry_key,payload,updated_at').eq('user_id',u.id).order('kind').order('entry_key').range(from,from+499);if(error)throw error;all.push(...data);if(data.length<500)break}rows=all;$('app').classList.remove('hide');status('동기화 완료 · '+new Date().toLocaleTimeString('ko-KR'));render()}
async function write(items,ignore=false){if(!user)throw Error('로그인 필요');if(items.length>500)throw Error('한 번에 최대 500개');if(!items.length)return;const {error}=await cloud.from(table).upsert(items.map(r=>({...r,user_id:user.id,updated_at:new Date().toISOString()})),{onConflict:'user_id,kind,entry_key',ignoreDuplicates:ignore});if(error)throw error;await load()}
async function remove(r){if(!confirm('선택한 기록을 삭제하시겠습니까?'))return;const {error}=await cloud.from(table).delete().eq('user_id',user.id).eq('kind',r.kind).eq('entry_key',r.entry_key);if(error)throw error;await load()}
async function run(fn){if(busy)return;busy=true;try{await fn()}catch(e){status('오류: '+(e.message||String(e)))}finally{busy=false}}
function clearFood(){editing=null;['food','kcal','carbs','protein','fat'].forEach(k=>$(k).value='');$('estimate').value='estimated'}
function render(){const date=$('nd').value,meal=entries('nutrition').filter(r=>r.payload.date===date);$('nutritionTotals').replaceChildren(...[['kcal','kcal',2100],['탄수화물 g','carbs',285],['단백질 g','protein',105],['지방 g','fat',60]].map(([label,k,g])=>{const n=sum(meal,k);const unknown=meal.some(r=>r.payload[k]==null);return metric(label,show(n)+(n!=null&&unknown?' + 미확인':''),n==null?null:n/g*100)}));$('nutritionList').replaceChildren(...meal.map(r=>{const p=r.payload,e=el('div',undefined,'entry');e.append(el('span',p.food+' · '+show(p.kcal)+' kcal · '+({estimated:'추정',recorded:'확인',unknown:'미확인'}[p.estimate])),button('수정',()=>{editing=r.entry_key;['food','kcal','carbs','protein','fat','estimate'].forEach(k=>$(k).value=p[k]??'')}),button('삭제',()=>remove(r)));return e}));const h=entries('health').find(r=>r.entry_key===$('hd').value)?.payload||{};$('healthMetrics').replaceChildren(...[['걸음','steps'],['거리 km','distanceKm'],['수면 분','sleepMinutes'],['체중 kg','weightKg']].map(([a,k])=>metric(a,show(h[k]))));renderWords();$('week').replaceChildren(...dates(7).map(d=>{const m=entries('nutrition').filter(r=>r.payload.date===d),h=entries('health').find(r=>r.entry_key===d)?.payload||{};const e=metric(d.slice(5),show(sum(m,'kcal'))+' kcal'+(m.some(r=>r.payload.kcal==null)?' + ?':''));e.append(el('small',show(h.steps)+' 보 / '+show(h.sleepMinutes)+'분 수면'));return e}))}

function wordState(p){return p.status==='memorized'||(!p.status&&p.level>0)?'memorized':'unmemorized'}
function wordIdentity(p){return p.word.normalize('NFKC').toLowerCase().trim()+'\u241f'+p.meaning.normalize('NFKC').replace(/\s+/g,' ').trim()}
function wordDetails(p,showMeaning=true){const d=el('div',undefined,'vocab-detail');for(const [title,value] of [['발음',p.pronunciation],['뜻',showMeaning?p.meaning:null],['사전 예문',p.examples],['개인 메모 · 수집 예문',p.memo],['저장 날짜',p.saved_date]]){if(value){d.append(el('h4',title),el('p',value))}}return d}
function wordCard(r,preview=false){const p=r.payload,e=el('details',undefined,'vocab-card');e.append(el('summary',(p.headword||p.word)+' · '+(wordState(p)==='memorized'?'암기':'미암기')+(p.memo&&/발음주의|강세주의/.test(p.memo)?' · 발음/강세 주의':'')),wordDetails(p));if(!preview){const a=el('div',undefined,'actions');a.append(button(wordState(p)==='memorized'?'미암기로':'암기로',()=>setWordStatus(r)),button('삭제',()=>remove(r)));e.append(a)}return e}
async function setWordStatus(r){const p=r.payload,ok=wordState(p)!=='memorized',d=new Date();if(ok)d.setDate(d.getDate()+1);await write([{kind:'vocab',entry_key:r.entry_key,payload:{...p,status:ok?'memorized':'unmemorized',level:ok?Math.max(1,p.level||0):0,due:dateKey(d)}}]);if(currentWord?.entry_key===r.entry_key)pick()}
let wordPage=0;
function renderWords(){const all=entries('vocab'),q=$('wordSearch').value.trim().toLowerCase(),filter=$('wordFilter').value,filtered=all.filter(r=>(filter==='all'||wordState(r.payload)===filter)&&[r.payload.word,r.payload.headword,r.payload.meaning,r.payload.memo,r.payload.examples].filter(Boolean).join(' ').toLowerCase().includes(q));$('wordCount').textContent='전체 '+all.length+'개 · 미암기 '+all.filter(r=>wordState(r.payload)==='unmemorized').length+'개 · 암기 '+all.filter(r=>wordState(r.payload)==='memorized').length+'개 · 검색 '+filtered.length+'개';filtered.sort((a,b)=>a.payload.word.localeCompare(b.payload.word));const pages=Math.max(1,Math.ceil(filtered.length/50));wordPage=Math.max(0,Math.min(wordPage,pages-1));$('wordList').replaceChildren(...filtered.slice(wordPage*50,wordPage*50+50).map(r=>wordCard(r)));$('wordPage').textContent=(wordPage+1)+' / '+pages;$('wordPrev').disabled=wordPage===0;$('wordNext').disabled=wordPage>=pages-1}
function pick(){const all=entries('vocab'),filter=$('wordFilter').value,matching=all.filter(r=>filter==='all'||wordState(r.payload)===filter),due=matching.filter(r=>!r.payload.due||r.payload.due<=dateKey());const pool=due.length?due:matching;const prev=pool.findIndex(r=>r.entry_key===currentWord?.entry_key);currentWord=pool.length?pool[(prev+1)%pool.length]:null;$('question').textContent=currentWord?.payload.word||'복습할 단어가 없습니다';$('answer').hidden=true;$('answer').textContent=currentWord?.payload.meaning||'';$('reviewContext').hidden=true;$('reviewContext').replaceChildren(...(currentWord?[wordDetails(currentWord.payload,false)]:[]))}
async function grade(ok){if(!currentWord)return;const p=currentWord.payload,d=new Date(),level=ok?Math.min((p.level||0)+1,6):0;d.setDate(d.getDate()+[0,1,3,7,14,30,60][level]);await write([{kind:'vocab',entry_key:currentWord.entry_key,payload:{...p,status:ok?'memorized':'unmemorized',level,due:dateKey(d)}}]);pick()}
let pendingVocab=[];
const optionalText=(v,max)=>v==null||v===''?'':text(v,max);
function validateVocab(p){if(!p||typeof p!=='object'||Array.isArray(p))throw Error('단어 객체 형식 오류');return {word:text(p.word,200),meaning:text(p.meaning,5000),headword:optionalText(p.headword,300),pronunciation:optionalText(p.pronunciation,500),examples:optionalText(p.examples,12000),memo:optionalText(p.memo,20000),source:'naver_print_pdf',status:p.status==='memorized'?'memorized':'unmemorized',saved_date:validDate(p.saved_date)?p.saved_date:null,level:p.status==='memorized'?1:0,due:dateKey()}}
async function vocabKey(p){const bytes=new TextEncoder().encode(wordIdentity(p)),hash=await crypto.subtle.digest('SHA-256',bytes);return 'v2:'+Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')}
function clearVocab() {pendingVocab=[];$('vocabFile').value='';$('vocabPreview').replaceChildren();$('vocabConfirm').disabled=true}
$('vocabFile').onchange=()=>run(async()=>{pendingVocab=[];$('vocabConfirm').disabled=true;$('vocabPreview').replaceChildren();const f=$('vocabFile').files?.[0];if(!f)return;if(f.size>50000000)throw Error('파일 크기 50MB 초과');const a=JSON.parse(await f.text());if(!Array.isArray(a)||!a.length||a.length>10000)throw Error('1–10,000개 단어의 JSON 배열을 선택하세요');pendingVocab=a.map(validateVocab);$('vocabPreview').append(el('p',pendingVocab.length+'개 확인 · 펼쳐서 발음, 예문, 메모를 검토하세요. PDF의 줄바꿈은 보존됩니다.'));for(const p of pendingVocab.slice(0,50))$('vocabPreview').append(wordCard({payload:p},true));if(pendingVocab.length>50)$('vocabPreview').append(el('small','미리보기는 처음 50개만 표시합니다. 전체 항목은 형식 검사를 완료했습니다.'));$('vocabConfirm').disabled=false});
$('vocabClear').onclick=clearVocab;
$('vocabConfirm').onclick=()=>run(async()=>{if(!pendingVocab.length)return;await load();if(!user)return;const existing=new Set(entries('vocab').map(r=>wordIdentity(r.payload))),items=[];let duplicates=0;for(const p of pendingVocab){const id=wordIdentity(p);if(existing.has(id)){duplicates++;continue}existing.add(id);items.push({kind:'vocab',entry_key:await vocabKey(p),payload:p})}if(!confirm(items.length+'개 신규 저장, '+duplicates+'개 중복 건너뜀. 기존 학습 기록은 유지됩니다.'))return;let saved=0;const progress=$('vocabProgress');$('vocabConfirm').disabled=true;try{for(let i=0;i<items.length;i+=100){const batch=items.slice(i,i+100).map(r=>({...r,user_id:user.id,updated_at:new Date().toISOString()}));const {error}=await cloud.from(table).upsert(batch,{onConflict:'user_id,kind,entry_key',ignoreDuplicates:true});if(error)throw error;saved+=batch.length;progress.textContent='저장 처리 '+saved+' / '+items.length+'개'}await load();clearVocab();pick();progress.textContent='가져오기 완료 · 신규 후보 '+saved+'개 · 기존/파일 내 중복 '+duplicates+'개';status(progress.textContent)}catch(e){progress.textContent='중단: '+saved+'개 처리. 같은 파일로 재시도하면 기존 단어를 건너뜁니다.';throw e}finally{$('vocabConfirm').disabled=!pendingVocab.length}});
$('nd').value=$('hd').value=dateKey();$('nd').onchange=()=>{clearFood();render()};$('hd').onchange=render;$('wordSearch').oninput=()=>{wordPage=0;renderWords()};$('wordFilter').onchange=()=>{wordPage=0;renderWords();pick()};$('wordPrev').onclick=()=>{wordPage--;renderWords()};$('wordNext').onclick=()=>{wordPage++;renderWords()};
$('refresh').onclick=()=>run(load);$('cancelEdit').onclick=clearFood;
$('nutritionForm').onsubmit=e=>{e.preventDefault();run(async()=>{const payload=nutritionPayload({date:getDate('nd'),...Object.fromEntries(['food','kcal','carbs','protein','fat','estimate'].map(k=>[k,$(k).value]))});await write([{kind:'nutrition',entry_key:editing||crypto.randomUUID(),payload}]);clearFood()})};
function parseArray(id,validator){const arr=JSON.parse($(id).value);if(!Array.isArray(arr)||!arr.length||arr.length>500)throw Error('1–500개 JSON 배열을 입력하세요');return arr.map(validator)}
$('nutritionImportBtn').onclick=()=>run(async()=>{const a=parseArray('nutritionImport',nutritionPayload);const items=a.map(p=>({kind:'nutrition',entry_key:'import:'+JSON.stringify(p),payload:p}));if(items.some(r=>r.entry_key.length>500))throw Error('가져오기 항목이 너무 깁니다. 개별 입력하세요');if(confirm(a.length+'개 식단 기록을 가져올까요?')){await write([...new Map(items.map(r=>[r.entry_key,r])).values()],true);$('nutritionImport').value=''}});
$('healthImportBtn').onclick=()=>run(async()=>{const a=parseArray('healthImport',healthPayload);if(!confirm(a.length+'일 건강 데이터를 저장/갱신할까요?'))return;await write([...new Map(a.map(p=>{const previous=entries('health').find(r=>r.entry_key===p.date)?.payload||{};const payload={...p};for(const k of ['steps','distanceKm','sleepMinutes','weightKg'])if(payload[k]==null&&typeof previous[k]==='number')payload[k]=previous[k];return [p.date,{kind:'health',entry_key:p.date,payload}]})).values()]);$('healthImport').value=''});
$('healthDelete').onclick=()=>run(async()=>{const r=entries('health').find(r=>r.entry_key===getDate('hd'));if(r)await remove(r)});
$('wordImport').onclick=()=>run(async()=>{const lines=$('words').value.split(/\r?\n/).filter(s=>s.trim());if(lines.length>500)throw Error('500개씩 나누어 주세요');const map=new Map();for(const line of lines){const i=line.indexOf('\t');if(i<1)throw Error('단어와 뜻 사이에 탭이 필요합니다');const word=text(line.slice(0,i),200),meaning=text(line.slice(i+1),2000),key=word.normalize('NFKC').toLowerCase()+'\u241f'+meaning.normalize('NFKC');if(key.length>500)throw Error('단어/뜻 조합이 너무 깁니다');map.set(key,{kind:'vocab',entry_key:key,payload:{word,meaning,level:0,due:dateKey()}})}if(!map.size)return;if(confirm(map.size+'개 단어를 가져올까요? 기존 학습 기록은 유지됩니다.')){await write([...map.values()],true);$('words').value='';pick()}});
$('nextWord').onclick=pick;$('showAnswer').onclick=()=>{$('answer').hidden=false;$('reviewContext').hidden=false};$('wrong').onclick=()=>run(()=>grade(false));$('right').onclick=()=>run(()=>grade(true));
$('backup').onclick=()=>run(async()=>{if(!user)throw Error('로그인 필요');await load();if(!user)return;const blob=new Blob([JSON.stringify({version:1,entries:rows},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='Personal_Hub_'+dateKey()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});

/* Explicit snapshot sync: no scraping, deletion, or automatic writes. */
let syncPreview=null;
function validateSyncWord(p){
  if(!p||typeof p!=='object'||Array.isArray(p))throw Error('단어 객체 형식 오류');
  const out={word:text(p.word,200),meaning:text(p.meaning,5000)};
  if(p.meaning_unverified===true||/^\(원본에 별도 뜻 없음/.test(out.meaning)){out.meaning_unverified=true;}
  if(p.status!=null){if(!['memorized','unmemorized'].includes(p.status))throw Error('암기 상태 형식 오류');out.status=p.status}
  for(const [k,max] of [['headword',300],['pronunciation',500],['examples',12000],['memo',20000],['naver_id',300]])if(p[k]!=null)out[k]=optionalText(p[k],max);
  if(p.saved_date!=null){if(!validDate(p.saved_date))throw Error('저장 날짜 형식 오류');out.saved_date=p.saved_date}
  return out;
}
function syncReset(){syncPreview=null;$('syncApply').disabled=true;$('syncResults').replaceChildren()}
$('syncFile').onchange=()=>{syncReset();$('syncBackup').disabled=!$('syncFile').files?.length};
$('syncBackup').onclick=()=>{const f=$('syncFile').files?.[0];if(!f)return;const url=URL.createObjectURL(f),a=el('a');a.href=url;a.download='naver-sync-snapshot.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$('syncCheck').onclick=()=>run(async()=>{
  syncReset();const f=$('syncFile').files?.[0];if(!f)throw Error('동기화 JSON 파일을 선택하세요');if(f.size>50000000)throw Error('50MB 이하 파일만 지원합니다');
  const snapshot=JSON.parse(await f.text());
  if(snapshot?.format!=='naver-sync-v1'||!Array.isArray(snapshot.words)||snapshot.words.length<1||snapshot.words.length>10000)throw Error('네이버 동기화 전용 JSON 형식이 아닙니다. PDF 이전 파일은 기존 가져오기를 이용하세요.');
  const reviewed=snapshot.reconciliation==="legacy-pdf-reviewed-v1";
  const incoming=snapshot.words.map(raw=>{const p=validateSyncWord(raw);if(reviewed){if(raw.legacy_key!=null){if(!/^v2:[a-f0-9]{64}$/.test(raw.legacy_key))throw Error("기존 키 형식 오류");p.legacy_key=raw.legacy_key;p.legacy_word=text(raw.legacy_word,200);p.legacy_meaning=text(raw.legacy_meaning,5000)}if(raw.reviewed_new===true)p.reviewed_new=true;if(!["memorized","unmemorized"].includes(p.status))throw Error("검토 파일 암기 상태 누락")}return p});
  await load();if(!user)return;
  const plan=reviewed?window.planNaverReconciliation(entries('vocab'),incoming,dateKey()):window.planNaverSync(entries('vocab'),incoming,dateKey());
  syncPreview={plan,userId:user.id,reviewed};
  const box=$('syncResults');if(reviewed)box.append(el('p',plan.conflicts.length?'검토 파일 불일치: 적용 차단':'PDF 복원 검토 파일: 기존 원본 백업 및 전체 대응 검증 완료','muted'));
  const metrics=el('div',undefined,'sync-summary');for(const [label,count] of [['신규',plan.add.length],['갱신',plan.update.length],['동일',plan.unchanged.length],['충돌',plan.conflicts.length]]){const cell=el('div');cell.append(el('small',label),el('b',String(count)));metrics.append(cell)}box.append(metrics);
  const unreadable=incoming.filter(p=>p.meaning_unverified);if(unreadable.length){const d=el('details');d.append(el('summary','뜻 미확인 '+unreadable.length+'개 · 기존 뜻·예문 보존'),el('p',unreadable.map(p=>p.word).join(', '),'muted'));box.append(d)}
  if(!plan.add.length&&!plan.update.length&&!plan.conflicts.length)box.append(el('p','이미 최신 상태입니다. 저장할 변경 사항이 없습니다.'));
  const labels={word:'단어 표기',meaning_unverified:'뜻 미확인',status:'암기 상태',meaning:'뜻',memo:'메모',examples:'예문',pronunciation:'발음',headword:'표제어',saved_date:'저장 날짜',naver_id:'식별자'};
  for(const item of plan.update){const d=el('details',undefined,'vocab-card');d.append(el('summary',item.word+' · '+item.fields.map(k=>labels[k]||k).join(', ')));for(const k of item.fields){const p=el('div',undefined,'vocab-detail');p.append(el('h4',labels[k]||k),el('p','기존: '+(item.before[k]??'—')),el('p','변경: '+(item.payload[k]??'—')));d.append(p)}box.append(d)}
  for(const item of plan.add)box.append(wordCard(item,true));
  if(plan.conflicts.length){const conflicts=el('details');conflicts.open=true;conflicts.append(el('summary','확인 필요 · '+plan.conflicts.length+'개 (저장 제외)'));for(const item of plan.conflicts)conflicts.append(el('p',item.word+' — '+item.reason,'muted'));box.append(conflicts)}
  $('syncApply').disabled=!plan.add.length&&!plan.update.length;
});
$('syncApply').onclick=()=>run(async()=>{
  if(!syncPreview||!user||syncPreview.userId!==user.id)return;
  const {plan,userId,reviewed}=syncPreview;
  if((reviewed||plan.conflicts.length||plan.add.length+plan.update.length>100)&&!confirm('신규 '+plan.add.length+'개, 갱신 '+plan.update.length+'개를 적용할까요? 충돌은 건너뛰고 기존 단어를 삭제하지 않습니다.'))return;
  $('syncApply').disabled=true;
  let added=0,updated=0,skipped=0;
  try{
    const {data:{user:u},error:authError}=await cloud.auth.getUser();if(authError||u?.id!==userId)throw Error('계정이 변경되었습니다. 다시 비교하세요.');
    for(let i=0;i<plan.add.length;i+=100){
      const batch=await Promise.all(plan.add.slice(i,i+100).map(async item=>({kind:'vocab',entry_key:item.payload.naver_id?'naver:'+item.payload.naver_id:await vocabKey(item.payload),payload:item.payload,user_id:userId,updated_at:new Date().toISOString()})));
      const {data,error}=await cloud.from(table).upsert(batch,{onConflict:'user_id,kind,entry_key',ignoreDuplicates:true}).select('entry_key');if(error)throw error;added+=data.length;skipped+=batch.length-data.length;
      status('동기화 처리 중 · 신규 '+added+' · 갱신 '+updated);
    }
    for(let i=0;i<plan.update.length;i+=10){
      const results=await Promise.allSettled(plan.update.slice(i,i+10).map(async item=>{
        const {data,error}=await cloud.from(table).update({payload:item.payload,updated_at:new Date().toISOString()}).eq('user_id',userId).eq('kind','vocab').eq('entry_key',item.entry_key).eq('updated_at',item.updated_at).select('entry_key');
        if(error)throw error;return data.length===1;
      }));
      for(const r of results){if(r.status==='fulfilled'){if(r.value)updated++;else skipped++}}
      status('동기화 처리 중 · 신규 '+added+' · 갱신 '+updated+' / '+plan.update.length);
      const failure=results.find(r=>r.status==='rejected');if(failure)throw failure.reason;
    }
    await load();pick();const message='동기화 완료 · 신규 '+added+' · 갱신 '+updated+' · 충돌/동시 변경 '+(plan.conflicts.length+skipped);status(message);syncReset();$('syncResults').append(el('p',message));
  }catch(e){syncPreview=null;$('syncResults').append(el('p','중단 · 신규 '+added+' · 갱신 '+updated+'개 반영. 다시 비교 후 적용하세요.'));throw e}
});

run(async()=>{await load();if(user&&location.hash==='#vocabulary')$('vocabulary')?.scrollIntoView({block:'start'})});
