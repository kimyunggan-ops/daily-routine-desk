'use strict';
window.planNaverSync = function planNaverSync(existing,incoming,today) {
  const clean=v=>String(v??"").normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/g,"");
  const word=v=>clean(v).trim().toLowerCase().replace(/[·|]/g,"").replace(/\s+/g," ").replace(/([\p{L}])\s+(\d+)$/u,"$1$2");
  const content=v=>clean(v).replace(/\s+/g,"");
  const id=p=>typeof p.naver_id==="string"?p.naver_id.trim():"";
  const identity=p=>word(p.word)+"\u241f"+content(p.meaning);
  const groups=(list,key)=>{const m=new Map();for(const x of list){const k=key(x);if(!k)continue;if(!m.has(k))m.set(k,[]);m.get(k).push(x)}return m};
  const byId=groups(existing,r=>id(r.payload)),byWord=groups(existing,r=>word(r.payload.word)),byMeaning=groups(existing,r=>identity(r.payload));
  const seenId=groups(incoming,id),seenMeaning=groups(incoming,identity),seenWord=groups(incoming,p=>word(p.word));
  const out={add:[],update:[],unchanged:[],conflicts:[]}, proposals=[];
  const conflict=(p,reason)=>out.conflicts.push({word:p.word,reason});
  for(const p of incoming){
    const sourceId=id(p), exact=byMeaning.get(identity(p))||[], named=byWord.get(word(p.word))||[], linked=sourceId?(byId.get(sourceId)||[]):[];
    if((sourceId&&seenId.get(sourceId).length>1)||(!sourceId&&seenMeaning.get(identity(p)).length>1)){conflict(p,"가져온 목록에 중복 항목");continue}
    if(linked.length>1||(!linked.length&&exact.filter(x=>!id(x.payload)||id(x.payload)===sourceId).length>1)){conflict(p,"기존 항목이 여러 개");continue}
    // For an unreadable definition, only link by a verified ID or uniquely matching legacy memo.
    // Never write the placeholder as a definition or create an ambiguous entry.
    const missing=p.meaning_unverified===true||/^\(원본에 별도 뜻 없음/.test(p.meaning||"");
    const memoMatch=missing&&sourceId&&named.length===1&&seenWord.get(word(p.word)).length===1&&
      content(p.memo).length>=20&&content(p.memo)===content(named[0].payload.memo)&&
      (!id(named[0].payload)||id(named[0].payload)===sourceId);
    const r=missing?(linked[0]||(memoMatch?named[0]:null)):(linked[0]||exact.find(x=>!id(x.payload)||id(x.payload)===sourceId));
    if(missing&&!r){conflict(p,"뜻 미확인: 기존 단어를 안전하게 식별하지 못함 (원본 보존)");continue;}
    if(!r){
      if(named.some(x=>!id(x.payload))||(!sourceId&&(named.length||seenWord.get(word(p.word)).length>1))){conflict(p,"같은 표제어의 다른 뜻: 수동 확인 필요");continue}
      if(!["memorized","unmemorized"].includes(p.status)){conflict(p,"신규 단어의 암기 상태 미확인");continue}
      const payload={word:p.word,meaning:p.meaning,source:"naver_sync",status:p.status,level:p.status==="memorized"?1:0,due:today};
      for(const k of ["headword","pronunciation","examples","memo","saved_date","naver_id"])if(p[k])payload[k]=p[k];
      out.add.push({payload});continue;
    }
    if(sourceId&&id(r.payload)&&sourceId!==id(r.payload)){conflict(p,"네이버 식별자 불일치");continue}
    // Stable source ID can also carry a corrected headword.
    if(!missing&&linked.length&&exact.some(x=>x.entry_key!==r.entry_key&&!id(x.payload))){conflict(p,"다른 기존 항목과 뜻이 충돌");continue}
    const payload={...r.payload},fields=[];
    if(sourceId&&!id(payload)){payload.naver_id=sourceId;fields.push("naver_id")}
    for(const k of ["word","meaning","headword","pronunciation","examples","memo","saved_date"]){
      if(!(missing&&(k==="meaning"||k==="examples"))&&typeof p[k]==="string"&&p[k].trim()&&content(payload[k])!==content(p[k])){payload[k]=p[k];fields.push(k)}
    }
    if(missing&&!payload.meaning_unverified){payload.meaning_unverified=true;fields.push("meaning_unverified")}
    if(!missing&&payload.meaning_unverified){delete payload.meaning_unverified;fields.push("meaning_unverified")}
    const previous=payload.status==="memorized"||(!payload.status&&payload.level>0)?"memorized":"unmemorized";
    if(["memorized","unmemorized"].includes(p.status)&&previous!==p.status){
      payload.status=p.status;payload.level=p.status==="memorized"?Math.max(1,payload.level||0):0;payload.due=today;fields.push("status")
    }
    proposals.push({entry_key:r.entry_key,updated_at:r.updated_at,before:r.payload,payload,fields,word:p.word});
  }
  const targets=groups(proposals,p=>p.entry_key);
  for(const p of proposals){
    if(targets.get(p.entry_key).length>1){conflict(p,"여러 입력이 같은 기존 단어와 충돌");continue}
    if(p.fields.length)out.update.push(p);else out.unchanged.push(p.word)
  }
  return out;
};

/* One-time reviewed PDF migration. Only exact existing keys and expected old text
   are accepted. All existing rows must be accounted for before any write. */
window.planNaverReconciliation=function(existing,incoming,today){
  const out={add:[],update:[],unchanged:[],conflicts:[]}, used=new Set(), ids=new Set();
  const keys=new Map(existing.map(r=>[r.entry_key,r]));
  const linked=new Map();
  for(const r of existing){const id=r.payload.naver_id;if(id){if(linked.has(id))throw Error("기존 식별자 중복");linked.set(id,r)}}
  const bad=(p,reason)=>out.conflicts.push({word:p.word,reason});
  for(const p of incoming){
    if(!/^[a-f0-9]{32}$/i.test(p.naver_id||"")||ids.has(p.naver_id)){bad(p,"식별자 누락 또는 중복");continue}ids.add(p.naver_id);
    const old=keys.get(p.legacy_key), current=linked.get(p.naver_id), r=current||old;
    if((!!p.legacy_key)===(p.reviewed_new===true)){bad(p,"검토 파일 매핑 오류");continue}
    if(current&&old&&current.entry_key!==old.entry_key){bad(p,"식별자와 기존 키 충돌");continue}
    if(!r){
      if(!p.reviewed_new||p.meaning_unverified||!p.meaning.trim()){bad(p,"기존 키 또는 신규 뜻 확인 실패");continue}
      const payload={word:p.word,meaning:p.meaning,status:p.status,level:p.status==="memorized"?1:0,due:today,source:"naver_sync"};
      for(const k of ["headword","pronunciation","examples","memo","saved_date","naver_id"])if(p[k])payload[k]=p[k];
      out.add.push({payload});continue
    }
    if(used.has(r.entry_key)||(!current&&(r.payload.word!==p.legacy_word||r.payload.meaning!==p.legacy_meaning||r.payload.source!=="naver_print_pdf"||r.payload.naver_id))){bad(p,"기존 원본 불일치 또는 중복 매핑");continue}
    used.add(r.entry_key);
    const payload={...r.payload},fields=[];
    for(const k of ["word","headword","pronunciation","examples","meaning","memo","saved_date","naver_id"]){
      if(p.meaning_unverified&&(k==="meaning"||k==="examples"))continue;
      if(typeof p[k]==="string"&&p[k].trim()&&p[k]!==payload[k]){payload[k]=p[k];fields.push(k)}
    }
    if(p.meaning_unverified===true&&!payload.meaning_unverified){payload.meaning_unverified=true;fields.push("meaning_unverified")}
    if(p.meaning_unverified!==true&&payload.meaning_unverified){delete payload.meaning_unverified;fields.push("meaning_unverified")}
    const previous=payload.status==="memorized"||(!payload.status&&payload.level>0)?"memorized":"unmemorized";
    if(previous!==p.status){payload.status=p.status;payload.level=p.status==="memorized"?Math.max(1,payload.level||0):0;payload.due=today;fields.push("status")}
    if(fields.length){
      // Preserve original PDF data in the owner's existing record, never on the public repository.
      if(!current&&!payload.legacy_pdf_backup){payload.legacy_pdf_backup={word:r.payload.word,headword:r.payload.headword,meaning:r.payload.meaning,examples:r.payload.examples,memo:r.payload.memo,pronunciation:r.payload.pronunciation,status:r.payload.status,level:r.payload.level,due:r.payload.due};}
      out.update.push({entry_key:r.entry_key,updated_at:r.updated_at,before:r.payload,payload,fields,word:p.word})
    }else out.unchanged.push(p.word);
  }
  for(const r of existing)if(!used.has(r.entry_key))bad(r.payload,"검토 파일에서 대응하는 기존 단어 없음");
  if(out.conflicts.length){out.add=[];out.update=[]}
  return out
};
