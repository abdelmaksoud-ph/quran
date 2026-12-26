const $=s=>document.querySelector(s), audio=$("#audio");
const DB_NAME="wird-audio-v1", STORE="tracks";
let db, current=null, repeat=false, activeFilter="all", downloaded=new Set();
let speedIdx=0; const RATES=[1,1.25,1.5,2,0.75];
/* Live data source: Shahat-Quran-API on GitHub Pages (free). Bundled surahs.js stays as offline fallback. */
const API_URL="https://abdelmaksoud-ph.github.io/Shahat-Quran-API/api/v1/surahs.json";
/* Sources in order: API primary (Way2Quran CDN) -> API fallbacks -> Archive.org direct -> Archive.org canonical */
const archiveDirect=id=>"https://ia800605.us.archive.org/14/items/way2sona_20151219_2128/"+String(id).padStart(3,"0")+".mp3";
const archiveCanon=id=>"https://archive.org/download/way2sona_20151219_2128/"+String(id).padStart(3,"0")+".mp3";
const urlsFor=s=>[...new Set([s.audio,...(s.fallbacks||[]),archiveDirect(s.id),archiveCanon(s.id)])];
async function syncFromAPI(){
  try{
    const r=await fetch(API_URL);if(!r.ok)throw Error("HTTP "+r.status);
    const data=await r.json();const list=data.surahs;
    if(!Array.isArray(list)||list.length!==114)throw Error("Unexpected API payload");
    const byId=new Map(window.SURAHS.map(s=>[s.id,s]));
    window.SURAHS=list.map(s=>{
      const b=byId.get(s.id)||{};
      return {id:s.id,name:s.name,ayahs:s.ayahs,type:s.type,
        audio:s.audio?.primary||b.audio,fallbacks:s.audio?.fallbacks||[],
        sourcePage:b.sourcePage||("https://surahquran.com/mp3/Alshahat_M_Anwar/"+s.id+".html")};
    });
    if(current)current=window.SURAHS.find(s=>s.id===current.id)||current;
    render();
    if(!localStorage.getItem("wird-api-synced")){localStorage.setItem("wird-api-synced","1");toast("تم تحميل سور القرآن من API")}
  }catch(e){console.info("API unavailable, using bundled data",e)}
}
let playSeq=0, srcIdx=0;
const preloader=new Audio(); preloader.preload="metadata";
const SVG_PLAY='<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
const SVG_PAUSE='<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
const SVG_DL='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>';
const SVG_OK='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
const SVG_ROW_PLAY='<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
const fmt=t=>{if(!Number.isFinite(t))return"0:00";return Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0")};
function toast(s){const el=$("#toast");el.textContent=s;el.classList.add("show");clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove("show"),2600)}
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:"id"});r.onsuccess=()=>{db=r.result;resolve(db)};r.onerror=()=>reject(r.error)})}
function dbReq(mode,fn){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,mode),st=tx.objectStore(STORE),req=fn(st);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function getTrack(id){return dbReq("readonly",s=>s.get(id))}
async function allTracks(){return dbReq("readonly",s=>s.getAll())}
async function saveTrack(track){return dbReq("readwrite",s=>s.put(track))}
async function removeTrack(id){return dbReq("readwrite",s=>s.delete(id))}
function render(){
  const q=$("#searchInput").value.trim();
  let list=window.SURAHS.filter(s=>(!q||s.name.includes(q)||String(s.id)===q)&&(activeFilter==="all"||activeFilter===s.type||(activeFilter==="downloaded"&&downloaded.has(s.id))));
  $("#surahCount").textContent=list.length+" سورة";
  $("#surahGrid").innerHTML=list.length?list.map(s=>`<article class="surah-card ${current?.id===s.id?"current":""}" data-row="${s.id}"><div class="surah-number"><span>${s.id}</span></div><div class="surah-info"><strong>${s.name}</strong><small>${s.type} • ${s.ayahs} آية${downloaded.has(s.id)?" • محفوظة":""}</small></div><div class="card-actions"><button class="mini-btn ${downloaded.has(s.id)?"saved":""}" data-download="${s.id}" title="${downloaded.has(s.id)?"حذف النسخة المحفوظة":"حفظ دون اتصال"}" aria-label="حفظ دون اتصال">${downloaded.has(s.id)?SVG_OK:SVG_DL}</button><button class="mini-btn play-btn ${current?.id===s.id&&!audio.paused?"playing":""}" data-play="${s.id}" title="استماع" aria-label="استماع">${SVG_ROW_PLAY}</button></div></article>`).join(""):'<div class="empty">لا توجد نتائج مطابقة.</div>';
}
async function refreshDownloads(){const rows=await allTracks();downloaded=new Set(rows.map(x=>x.id));$("#storageLabel").textContent=downloaded.size+" سورة محفوظة";$("#storageText").textContent=downloaded.size?`لديك ${downloaded.size} سورة جاهزة للاستماع دون اتصال.`:"حمّل السور التي تحبها لتستمع إليها في أي وقت.";$("#storageBar").style.width=(downloaded.size/114*100)+"%";render()}
function setMediaSession(s){
  if(!("mediaSession" in navigator)||!s)return;
  try{
    navigator.mediaSession.metadata=new MediaMetadata({title:"سورة "+s.name,artist:"الشحات محمد أنور",album:"وِرد | المصحف المرتل",artwork:[{src:"./assets/icon.svg",sizes:"any",type:"image/svg+xml"}]});
    navigator.mediaSession.setActionHandler("play",()=>togglePlay());
    navigator.mediaSession.setActionHandler("pause",()=>audio.pause());
    navigator.mediaSession.setActionHandler("previoustrack",()=>playSurah(Math.max(1,s.id-1)));
    navigator.mediaSession.setActionHandler("nexttrack",()=>playSurah(Math.min(114,s.id+1)));
  }catch(e){}
}
function startRemote(s,idx,seq){
  srcIdx=idx;
  audio.playbackRate=RATES[speedIdx];
  audio.src=urlsFor(s)[idx];
  audio.play().then(()=>{
    if(seq!==playSeq)return;
    $("#playBtn").classList.remove("loading");updatePlayer();updateRowStates();
    localStorage.setItem("wird-last",s.id);preloadNext(s);
  }).catch(err=>{
    if(seq!==playSeq||err?.name==="AbortError")return;
    if(idx<urlsFor(s).length-1){console.warn("Source "+idx+" failed, falling back:",err?.message);startRemote(s,idx+1,seq)}
    else{$("#playBtn").classList.remove("loading");updatePlayer();toast("تعذر تشغيل الملف. تحقق من الاتصال ثم حاول مرة أخرى.")}
  });
}
function preloadNext(s){
  if(!s||s.id>=114)return;
  const n=window.SURAHS.find(x=>x.id===s.id+1);
  if(!n||downloaded.has(n.id))return;
  try{preloader.src=urlsFor(n)[0];preloader.load()}catch(e){}
}
async function playSurah(id){
  const s=window.SURAHS.find(x=>x.id===Number(id));if(!s)return;
  const seq=++playSeq;
  current=s;$("#playBtn").classList.add("loading");
  let saved=null;try{saved=await getTrack(s.id)}catch(e){console.warn("IndexedDB unavailable, streaming instead",e)}
  if(seq!==playSeq)return;
  if(audio.dataset.blobUrl)URL.revokeObjectURL(audio.dataset.blobUrl);delete audio.dataset.blobUrl;
  $("#player").classList.remove("collapsed");setMediaSession(s);
  if(saved?.blob){
    srcIdx=-1;
    const u=URL.createObjectURL(saved.blob);audio.dataset.blobUrl=u;audio.src=u;audio.playbackRate=RATES[speedIdx];
    audio.play().then(()=>{if(seq!==playSeq)return;$("#playBtn").classList.remove("loading");updatePlayer();updateRowStates();localStorage.setItem("wird-last",s.id);preloadNext(s)})
      .catch(()=>{if(seq!==playSeq)return;$("#playBtn").classList.remove("loading");toast("تعذر تشغيل النسخة المحفوظة.")});
  }else{
    startRemote(s,0,seq);
  }
  updatePlayer();updateRowStates();
}
function updatePlayer(){
  if(!current)return;
  const playing=!audio.paused;
  $("#playerTitle").textContent="سورة "+current.name;
  $("#playBtn").innerHTML=playing?SVG_PAUSE:SVG_PLAY;
  document.body.classList.toggle("playing",playing);
  $("#continueName").textContent="تابع: سورة "+current.name;
  $("#continueHint").textContent="الشيخ الشحات محمد أنور • "+current.ayahs+" آية";
  document.title=(playing?"▶ ":"")+"سورة "+current.name+" | الشحات محمد أنور";
  if("mediaSession" in navigator)navigator.mediaSession.playbackState=playing?"playing":"paused";
  $("#player").classList.add("show");
}
/* Cheap row-state sync — avoids rebuilding all 114 rows on every play/pause (mobile jank). */
function updateRowStates(){
  document.querySelectorAll(".surah-card").forEach(el=>{
    const isCur=current&&+el.dataset.row===current.id;
    el.classList.toggle("current",!!isCur);
    const btn=el.querySelector("[data-play]");
    if(btn)btn.classList.toggle("playing",!!isCur&&!audio.paused);
  });
}
function togglePlay(){
  if(!current){playSurah(Number(localStorage.getItem("wird-last"))||1);return}
  /* After a reload the last surah is restored but its audio was never loaded —
     play() on an empty element does nothing, so load it properly first. */
  if(!audio.currentSrc){playSurah(current.id);return}
  if(audio.paused)audio.play().catch(()=>toast("تعذر التشغيل"));else audio.pause();
  updatePlayer();updateRowStates();
}

/* ── Sleep timer ─────────────────────────────────────────────────── */
let sleepTimer=null, sleepEndMode=false, sleepRemaining=0, sleepTick=null;
function sleepClear(){if(sleepTimer){clearTimeout(sleepTimer);sleepTimer=null};if(sleepTick){clearInterval(sleepTick);sleepTick=null};sleepEndMode=false;sleepRemaining=0;document.querySelectorAll(".sleep-chips .chip").forEach(c=>c.classList.remove("active"))}
function sleepSetMinutes(min){sleepClear();sleepRemaining=min*60;sleepEndMode=false;document.querySelectorAll(".sleep-chips .chip").forEach(c=>{c.classList.toggle("active",+c.dataset.min===min)});$("#sleepMenu").classList.remove("show");$("#sleepMenu").hidden=true;toast("مؤقّت النوم: "+min+" دقيقة");sleepTick=setInterval(()=>{sleepRemaining--;if(sleepRemaining<=0){sleepClear();audio.pause();updatePlayer();toast("أوقف المؤقّت التشغيل")}},1000);sleepTimer=setTimeout(()=>{sleepClear();audio.pause();updatePlayer();toast("أوقف المؤقّت التشغيل")},min*60*1000)}
function sleepSetEnd(){sleepClear();sleepEndMode=true;document.querySelectorAll(".sleep-chips .chip").forEach(c=>{c.classList.toggle("active",c.dataset.end==="1")});$("#sleepMenu").classList.remove("show");$("#sleepMenu").hidden=true;toast("سيتوقف بعد نهاية السورة")}
async function downloadSurah(id){
  const s=window.SURAHS.find(x=>x.id===Number(id));if(!s)return;
  if(downloaded.has(s.id)){if(confirm("هذه السورة محفوظة بالفعل. هل تريد حذف النسخة المحفوظة؟")){await removeTrack(s.id);await refreshDownloads();toast("تم حذف النسخة المحفوظة.")}return}
  toast("جارٍ تحميل سورة "+s.name+"…");
  try{let res=null;for(const u of urlsFor(s)){try{const r=await fetch(u,{mode:"cors"});if(r.ok){res=r;break}}catch(e){console.warn("download source failed, trying fallback",u,e)}}if(!res)throw Error("All sources failed");const blob=await res.blob();if(!blob.type.includes("audio")&&blob.size<10000)throw Error("Invalid audio");await saveTrack({id:s.id,name:s.name,blob,size:blob.size,savedAt:Date.now()});await refreshDownloads();toast("تم حفظ سورة "+s.name+" دون اتصال.")}
  catch(e){console.error(e);toast("المصدر لا يسمح بالحفظ المباشر من المتصفح. استخدم رابط التحميل من صفحة السورة.")}
}
$("#surahGrid").addEventListener("click",e=>{
  const d=e.target.closest("[data-download]");if(d){downloadSurah(d.dataset.download);return}
  const p=e.target.closest("[data-play]");if(p){playSurah(p.dataset.play);return}
  const r=e.target.closest("[data-row]");if(r)playSurah(r.dataset.row);
});
$("#searchInput").addEventListener("input",render);
document.querySelectorAll(".filter").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".filter").forEach(x=>x.classList.remove("active"));b.classList.add("active");activeFilter=b.dataset.filter;render()}));
$("#playBtn").onclick=togglePlay;
$("#continueBtn").onclick=()=>togglePlay();
$("#prevBtn").onclick=()=>playSurah(Math.max(1,(current?.id||2)-1));
$("#nextBtn").onclick=()=>playSurah(Math.min(114,(current?.id||0)+1));
$("#repeatBtn").onclick=()=>{repeat=!repeat;$("#repeatBtn").classList.toggle("active",repeat);toast(repeat?"تم تفعيل تكرار السورة":"تم إيقاف التكرار")};
$("#speedBtn").onclick=()=>{speedIdx=(speedIdx+1)%RATES.length;audio.playbackRate=RATES[speedIdx];$("#speedBtn").textContent=RATES[speedIdx]+"×";toast("سرعة التلاوة "+RATES[speedIdx]+"×")};
$("#downloadCurrent").onclick=()=>current&&downloadSurah(current.id);
$("#closePlayer").onclick=()=>$("#player").classList.toggle("collapsed");
audio.addEventListener("play",updatePlayer);
audio.addEventListener("waiting",()=>$("#playBtn").classList.add("loading"));
audio.addEventListener("playing",()=>$("#playBtn").classList.remove("loading"));
audio.addEventListener("pause",()=>{updatePlayer();updateRowStates()});
audio.addEventListener("error",()=>{
  if(!current||audio.dataset.blobUrl)return;
  if(srcIdx>=0&&srcIdx<urlsFor(current).length-1){console.warn("Audio stream error on source "+srcIdx+", trying next");startRemote(current,srcIdx+1,playSeq)}
  else{$("#playBtn").classList.remove("loading");toast("تعذر تشغيل الملف. تحقق من الاتصال ثم حاول مرة أخرى.")}
});
audio.addEventListener("timeupdate",()=>{if(!audio.duration)return;$("#seek").value=audio.currentTime/audio.duration*100;$("#currentTime").textContent=fmt(audio.currentTime);$("#duration").textContent=fmt(audio.duration)});
$("#seek").oninput=e=>{if(audio.duration)audio.currentTime=audio.duration*e.target.value/100};
audio.addEventListener("ended",()=>{if(sleepEndMode){sleepClear();return}if(repeat){audio.currentTime=0;audio.play()}else if(current?.id<114)playSurah(current.id+1)});
document.addEventListener("keydown",e=>{
  if(e.code==="Space"&&!/INPUT|TEXTAREA/.test(document.activeElement?.tagName||"")){e.preventDefault();togglePlay()}
});
function applyTheme(light){document.body.classList.toggle("light",light);const m=document.querySelector('meta[name="theme-color"]');if(m)m.content=light?"#f4f1e6":"#06110f"}
$("#themeBtn").onclick=()=>{applyTheme(!document.body.classList.contains("light"));localStorage.setItem("wird-theme",document.body.classList.contains("light")?"light":"dark")};
applyTheme(localStorage.getItem("wird-theme")==="light");
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.error));
render();syncFromAPI();
(async()=>{try{await openDB();await refreshDownloads();const last=Number(localStorage.getItem("wird-last"));if(last){current=window.SURAHS.find(s=>s.id===last);if(current)updatePlayer()}}catch(e){console.error(e);render();toast("التخزين المحلي غير متاح في هذا المتصفح. الاستماع يعمل كالمعتاد.")}})();
$("#sleepBtn").onclick=e=>{e.stopPropagation();const m=$("#sleepMenu");m.hidden=!m.hidden;m.classList.toggle("show",!m.hidden)};
document.querySelectorAll(".sleep-chips .chip").forEach(c=>c.onclick=()=>{if(c.dataset.end){sleepSetEnd()}else{sleepSetMinutes(+c.dataset.min)}});
$("#sleepCancel").onclick=()=>{sleepClear();$("#sleepMenu").classList.remove("show");$("#sleepMenu").hidden=true;toast("تم إلغاء المؤقّت")};
$("#sleepCustomBtn").onclick=()=>{const v=+$("#sleepCustom").value;if(!v||v<1||v>300){toast("أدخل مدة بين 1 و300 دقيقة");return}sleepSetMinutes(v);$("#sleepCustom").value=""};
document.addEventListener("click",e=>{if(!e.target.closest("#sleepMenu,#sleepBtn")){$("#sleepMenu").classList.remove("show");$("#sleepMenu").hidden=true}});

