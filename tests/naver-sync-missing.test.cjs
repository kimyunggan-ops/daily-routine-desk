/* Run with node --test tests/naver-sync-missing.test.cjs */
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const ctx={window:{}};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'../naver-sync.js'),'utf8'),ctx);
const plan=ctx.window.planNaverSync,day='2026-12-24';
const memo='A long enough matching personal memo, not a generic definition.';
const old={entry_key:'1',updated_at:'v1',payload:{word:'sáles pìtch',meaning:'original definition',examples:'old example',memo,status:'memorized',level:1}};
const incoming={word:'sáles pìtch',meaning:'(뜻 미확인 — 원본 확인 필요)',meaning_unverified:true,examples:'wrong',memo,naver_id:'sample-card-id',status:'unmemorized'};
test('unique matching memo links and preserves definition and examples',()=>{const r=plan([old],[incoming],day);assert.equal(r.update.length,1);assert.equal(r.update[0].payload.meaning,old.payload.meaning);assert.equal(r.update[0].payload.examples,old.payload.examples);assert.equal(r.update[0].payload.status,'unmemorized');assert.equal(r.update[0].payload.naver_id,incoming.naver_id);});
test('stable ID links despite edited memo',()=>{const r=plan([{...old,payload:{...old.payload,naver_id:incoming.naver_id}}],[{...incoming,memo:'new memo'}],day);assert.equal(r.update.length,1);assert.equal(r.update[0].payload.meaning,old.payload.meaning);});
test('no match, changed memo, conflicting ID and ambiguous word are skipped',()=>{for(const rows of [[],[{...old,payload:{...old.payload,memo:'other'}}],[{...old,payload:{...old.payload,naver_id:'other'}}],[old,{...old,entry_key:'2'}]]){const r=plan(rows,[incoming],day);assert.equal(r.add.length+r.update.length,0);assert.equal(r.conflicts.length,1);}});
test('normal known definitions still update',()=>{const r=plan([old],[{...incoming,meaning_unverified:false,meaning:old.payload.meaning}],day);assert.equal(r.update.length,1);});
