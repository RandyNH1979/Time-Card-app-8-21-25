// === Config ===
const SUPABASE_URL = "https://yerltnqhksoreidtvhyo.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inllcmx0bnFoa3NvcmVpZHR2aHlvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTU2MTc3NDEsImV4cCI6MjA3MTE5Mzc0MX0.BoQJ_HRXgtz0sh1ilcYbkz_sHCiD18eplX7doJ_vt2M";
const TABLE = "time_entries";

// === Supabase ===
let sb = null;
let session = null;

function ensureSupabaseLoaded() {
  if (!window.supabase) throw new Error("Supabase library not loaded. Check your internet connection.");
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error("Missing Supabase URL or anon key in script.js");
  if (!sb) sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

// === Utils ===
const pad2 = (n)=> String(n).padStart(2,"0");
function toLocalISO(d){ return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`; }
function parseISO(s){ const [y,m,d]=s.split("-").map(Number); return new Date(y,(m||1)-1,d||1); }
function startOfWeekSunday(dateStr){ const base=dateStr?parseISO(dateStr):new Date(); const dow=base.getDay(); const sun=new Date(base.getFullYear(),base.getMonth(),base.getDate()-dow); return toLocalISO(sun); }
function addDaysISO(dateStr, days){ const d=parseISO(dateStr); d.setDate(d.getDate()+days); return toLocalISO(d); }
function weekday(s){ return parseISO(s).toLocaleDateString(undefined,{weekday:"long"}); }
function isValidTime(t){ return typeof t==='string' && /^\d{2}:\d{2}$/.test(t); }
function minutesBetweenSafe(a,b){ if(!isValidTime(a)||!isValidTime(b)) return 0; const [ah,am]=a.split(":").map(Number),[bh,bm]=b.split(":").map(Number); let s=ah*60+am,e=bh*60+bm; if(e<s) e+=24*60; return Math.max(0,e-s); }
function lastEndMin(segs){ const ends=segs.map(s=>isValidTime(s.end)?s.end:null).filter(Boolean).map(t=>{const [h,m]=t.split(":").map(Number); return h*60+m;}); if(!ends.length) return null; return Math.max(...ends); }
function formatHM(mins){ mins=Math.max(0,Math.round(mins||0)); const h=Math.floor(mins/60); const m=mins%60; return `${h}:${pad2(m)}`; }

// === DOM refs ===
const elAuthMsg = document.getElementById("authMsg");
const elAuthErr = document.getElementById("authError");
const elRoleStatus = document.getElementById("roleStatus");
const elTabEmployee = document.getElementById("tabEmployee");
const elTabManager = document.getElementById("tabManager");
const elSectionEmployee = document.getElementById("employee");
const elSectionManager = document.getElementById("manager");
const elWeekStart = document.getElementById("weekStart");
const elDays = document.getElementById("days");
const elEmployee = document.getElementById("employeeName");
const elWeeklyPaid = document.getElementById("weeklyPaid");
const elWeeklyMA = document.getElementById("weeklyMA");
const elWeeklyTravel = document.getElementById("weeklyTravel");
const elJobTotalsTable = document.querySelector("#jobTotalsTable tbody");
const elMgrEmployee = document.getElementById("mgrEmployee");
const elMgrWeek = document.getElementById("mgrWeek");
const elMgrDays = document.getElementById("managerDays");
const elMgrTotals = document.getElementById("mgrTotals");
const elMgrActions = document.getElementById("mgrActions");
const elMgrPaid = document.getElementById("mgrWeeklyPaid");
const elMgrMA = document.getElementById("mgrWeeklyMA");
const elMgrTravel = document.getElementById("mgrWeeklyTravel");
const elMgrJobTotalsBody = document.querySelector("#mgrJobTotalsTable tbody");
const elMgrJobTotalsEmpty = document.getElementById("mgrJobTotalsEmpty");

// Tabs
function setTab(which){ if(which==="manager"){ elTabEmployee.classList.remove("active"); elTabManager.classList.add("active"); elSectionEmployee.classList.add("hidden"); elSectionManager.classList.remove("hidden"); } else { elTabManager.classList.remove("active"); elTabEmployee.classList.add("active"); elSectionManager.classList.add("hidden"); elSectionEmployee.classList.remove("hidden"); } }
elTabEmployee.addEventListener("click", ()=> setTab("employee"));
elTabManager.addEventListener("click", ()=> setTab("manager"));

// === Auth & Role ===
async function checkManagerRole(userId){ try{ const {data,error} = await sb.from("app_users").select("role").eq("user_id",userId).maybeSingle(); if(error) return false; return data?.role==="manager"; }catch{ return false; } }
async function refreshAuthAndRole(){ const {data} = await sb.auth.getSession(); session=data?.session||null; if(!session){ elRoleStatus.textContent="Not signed in."; elTabManager.style.display="none"; return; } const isMgr=await checkManagerRole(session.user.id); elRoleStatus.textContent=isMgr?"Signed in: manager":"Signed in: employee"; elTabManager.style.display=isMgr?"inline-block":"none"; if(isMgr) await loadManagerFilters(); }
function showAuthError(msg){ elAuthErr.textContent = msg || ""; }
function showAuthMsg(msg){ elAuthMsg.textContent = msg || ""; }

document.getElementById("btnSignUp").addEventListener("click", async ()=>{ try{ ensureSupabaseLoaded(); showAuthError(""); showAuthMsg("Creating account..."); const email=document.getElementById("email").value.trim(); const password=document.getElementById("password").value; if(!email||!password) throw new Error("Enter email and password."); const {error}=await sb.auth.signUp({email,password}); showAuthMsg(error?error.message:"Account created. Now sign in."); if(error) showAuthError("Sign up error: " + error.message); }catch(e){ showAuthError("Sign up exception: " + (e?.message||e)); } });

document.getElementById("btnSignIn").addEventListener("click", async ()=>{ try{ ensureSupabaseLoaded(); showAuthError(""); showAuthMsg("Signing in..."); const email=document.getElementById("email").value.trim(); const password=document.getElementById("password").value; if(!email||!password) throw new Error("Enter email and password."); const { error }=(await sb.auth.signInWithPassword({email,password})).error; showAuthMsg(error?error.message:"Signed in."); if(error) showAuthError("Sign in error: " + error.message); await refreshAuthAndRole(); if(!error) document.getElementById("authBox").classList.add("hidden"); }catch(e){ showAuthError("Sign in exception: " + (e?.message || e)); } });

document.getElementById("btnSignOut").addEventListener("click", async ()=>{ try{ ensureSupabaseLoaded(); const {error} = await sb.auth.signOut(); if(error) throw error; showAuthMsg("Signed out."); document.getElementById("authBox").classList.remove("hidden"); }catch(e){ showAuthError("Sign out error: " + (e?.message || e)); } });

// === Employee Mode ===
function emptyWeek(){ return Array.from({length:7}, ()=>({ segments:[{job:"Shop",start:"",end:"",ma:false}], hadLunch:true, droveTruck:false, returnToShop:"", comment:"" })); }
let weekModel = emptyWeek();

function renderDay(container, model, i, dateStr){ const d=model[i]; const day=document.createElement("div"); day.className="day"; day.innerHTML=`
  <h3>${weekday(dateStr)} — ${dateStr}</h3>
  <div class="segments"></div>
  <button class="btn addSeg">+ Add Job</button>
  <div class="row small">
    <label class="inline"><input type="checkbox" class="hadLunch" ${d.hadLunch?"checked":""}> <span>Had Lunch (deduct 0.5h)</span></label>
    <label class="inline"><input type="checkbox" class="droveTruck" ${d.droveTruck?"checked":""}> <span>Drove Company Truck</span></label>
    <label>Return to Shop <input type="time" class="returnToShop" value="${d.returnToShop}" placeholder="--:-- PM"></label>
  </div>
  <label>Notes
    <textarea class="comment" placeholder="Notes">${d.comment||""}</textarea>
  </label>
  <div class="small muted">Travel between jobs and to shop are tracked; Paid includes lunch deduction and truck travel if checked.</div>
  <div class="small">Segment Hours: <span class="segHours">0:00</span> • Travel (between jobs): <span class="travBetween">0:00</span> • Travel to Shop: <span class="travShop">0:00</span> • <b>Paid:</b> <span class="paid">0:00</span> • <b>MA:</b> <span class="ma">0:00</span></div>
`; container.appendChild(day);
  const segWrap = day.querySelector(".segments");
  function renderSegments(){ segWrap.innerHTML=""; d.segments.forEach((seg,idx)=>{ const row=document.createElement("div"); row.className="segment"; row.innerHTML=`
    <div class="row">
      <label>Job / Location <input type="text" list="job-suggestions" class="job" value="${seg.job}"></label>
      <label>Start <input type="time" class="start" value="${seg.start}"></label>
      <label>End <input type="time" class="end" value="${seg.end}" placeholder="--:-- PM"></label>
      <label class="inline"><input type="checkbox" class="ma" ${seg.ma?"checked":""}> <span>MA</span></label>
      <div class="small muted">Job: <span class="jobdur">0:00</span></div>
      <button class="btn danger del">Delete</button>
    </div>`; segWrap.appendChild(row);
    const job=row.querySelector(".job"), start=row.querySelector(".start"), end=row.querySelector(".end"), ma=row.querySelector(".ma"); const dur=row.querySelector(".jobdur");
    function upd(){ dur.textContent=formatHM(minutesBetweenSafe(seg.start, seg.end)); }
    job.oninput=(e)=>{ seg.job=e.target.value; refreshJobSuggestions(); recalcEmployee(); };
    start.oninput=(e)=>{ seg.start=e.target.value; upd(); recalcEmployee(); };
    end.oninput=(e)=>{ seg.end=e.target.value; upd(); recalcEmployee(); };
    ma.onchange=(e)=>{ seg.ma=e.target.checked; recalcEmployee(); };
    row.querySelector(".del").onclick=()=>{ d.segments.splice(idx,1); if(d.segments.length===0) d.segments.push({job:"Shop",start:"",end:"",ma:false}); renderSegments(); recalcEmployee(); };
    upd(); }); }
  renderSegments();
  day.querySelector(".addSeg").onclick=()=>{ d.segments.push({job:"",start:"",end:"",ma:false}); renderSegments(); };
  day.querySelector(".hadLunch").onchange=(e)=>{ d.hadLunch=e.target.checked; recalcEmployee(); };
  day.querySelector(".droveTruck").onchange=(e)=>{ d.droveTruck=e.target.checked; recalcEmployee(); };
  day.querySelector(".returnToShop").oninput=(e)=>{ d.returnToShop=e.target.value; recalcEmployee(); };
  day.querySelector(".comment").oninput=(e)=>{ d.comment=e.target.value; };
  day._spans={ segHours:day.querySelector(".segHours"), travBetween:day.querySelector(".travBetween"), travShop:day.querySelector(".travShop"), paid:day.querySelector(".paid"), ma:day.querySelector(".ma") };
}

function renderWeek(container, model, ws){ container.innerHTML=""; for(let i=0;i<7;i++) renderDay(container, model, i, addDaysISO(ws,i)); }

function travelBetweenJobsMinutes(segs){ let total=0; for(let i=0;i<segs.length-1;i++) total += minutesBetweenSafe(segs[i].end, segs[i+1].start); return total; }
function paidMinutesDay(segs, hadLunch, droveTruck, returnToShop){ const starts=segs.map(s=>s.start).filter(isValidTime); if(starts.length===0) return 0; const first=starts.sort()[0]; const last=lastEndMin(segs); let endHM=null; if(droveTruck && isValidTime(returnToShop)) endHM=returnToShop; else if(last!=null) endHM=`${Math.floor(last/60)}:${pad2(last%60)}`; if(!endHM) return 0; let mins=minutesBetweenSafe(first,endHM); if(hadLunch) mins-=30; return Math.max(0, mins); }
function maMinutesDay(segs){ const maSegs=segs.filter(s=>s.ma); if(maSegs.length===0) return 0; const starts=maSegs.map(s=>s.start).filter(isValidTime); const ends=maSegs.map(s=>s.end).filter(isValidTime); if(!starts.length||!ends.length) return 0; const first=starts.sort()[0]; const last=ends.sort().slice(-1)[0]; return minutesBetweenSafe(first,last); }

function recalcEmployee(){ let totPaid=0, totMA=0, totTrav=0, totTravShop=0; const jobMap=new Map(); for(let i=0;i<7;i++){ const d=weekModel[i], segs=d.segments; let segMins=0; for(const seg of segs){ const mins=minutesBetweenSafe(seg.start, seg.end); segMins+=mins; if(seg.job && mins>0) jobMap.set(seg.job, (jobMap.get(seg.job)||0)+mins); } const travBetween=travelBetweenJobsMinutes(segs); const last=lastEndMin(segs); let travShop=0; if(d.droveTruck && isValidTime(d.returnToShop) && last!=null) travShop=minutesBetweenSafe(`${Math.floor(last/60)}:${pad2(last%60)}`, d.returnToShop); const paid=paidMinutesDay(segs,d.hadLunch,d.droveTruck,d.returnToShop); const ma=maMinutesDay(segs); const spans=elDays.children[i]?elDays.children[i]._spans:null; if(spans){ spans.segHours.textContent=formatHM(segMins); spans.travBetween.textContent=formatHM(travBetween); spans.travShop.textContent=formatHM(travShop); spans.paid.textContent=formatHM(paid); spans.ma.textContent=formatHM(ma); } totPaid+=paid; totMA+=ma; totTrav+=travBetween; totTravShop+=travShop; } elWeeklyPaid.textContent=formatHM(totPaid); elWeeklyMA.textContent=formatHM(totMA); elWeeklyTravel.textContent=formatHM(totTrav+totTravShop); if(elJobTotalsTable){ elJobTotalsTable.innerHTML=""; for(const [job,mins] of Array.from(jobMap.entries()).sort((a,b)=>b[1]-a[1])){ const tr=document.createElement("tr"); tr.innerHTML=`<td>${job||"(Unnamed Job)"}</td><td>${formatHM(mins)}</td>`; elJobTotalsTable.appendChild(tr); } } }

document.getElementById("btnAddDay").onclick = ()=>{ renderWeek(elDays, weekModel, elWeekStart.value); recalcEmployee(); };

document.getElementById("btnCSV").onclick = ()=>{ const headers=["Employee","Date","Weekday","Job","MA","Start","End","Notes","JobHH:MM","PaidHH:MM","MAHH:MM","TravelBetweenHH:MM","TravelToShopHH:MM"]; const lines=[headers.join(",")]; for(let i=0;i<7;i++){ const dateStr=addDaysISO(elWeekStart.value,i); const wd=weekday(dateStr); const d=weekModel[i]; const travBetween=travelBetweenJobsMinutes(d.segments); const last=lastEndMin(d.segments); const travShop=(d.droveTruck && isValidTime(d.returnToShop) && last!=null)? minutesBetweenSafe(`${Math.floor(last/60)}:${pad2(last%60)}`, d.returnToShop):0; const paid=paidMinutesDay(d.segments,d.hadLunch,d.droveTruck,d.returnToShop); const ma=maMinutesDay(d.segments); for(const seg of d.segments){ lines.push([ (elEmployee.value||"Crew"),dateStr,wd,seg.job,seg.ma?"TRUE":"FALSE",seg.start,seg.end,`"${(d.comment||"").replaceAll('"','""')}"` , formatHM(minutesBetweenSafe(seg.start, seg.end)), formatHM(paid), formatHM(ma), formatHM(travBetween), formatHM(travShop) ].join(",")); } } lines.push(""); lines.push("Weekly Totals by Job"); lines.push("Job,TotalHH:MM"); const jobMap=new Map(); for(let i=0;i<7;i++) for(const seg of weekModel[i].segments){ const mins=minutesBetweenSafe(seg.start, seg.end); if(seg.job && mins>0) jobMap.set(seg.job,(jobMap.get(seg.job)||0)+mins); } for(const [job,mins] of Array.from(jobMap.entries()).sort((a,b)=>b[1]-a[1])) lines.push(`${job||"(Unnamed Job)"},${formatHM(mins)}`); const csv=lines.join("\n"); const url=URL.createObjectURL(new Blob([csv],{type:"text/csv"})); const a=document.createElement("a"); a.href=url; a.download="weekly_timecard.csv"; a.click(); URL.revokeObjectURL(url); };

document.getElementById("btnSubmitWeek").onclick = async ()=>{ try{ if(!session){ alert("Please sign in first."); return; } const emp=elEmployee.value||"Crew"; for(let i=0;i<7;i++){ const dateStr=addDaysISO(elWeekStart.value,i); const d=weekModel[i]; const paidH=paidMinutesDay(d.segments,d.hadLunch,d.droveTruck,d.returnToShop)/60; const maH=maMinutesDay(d.segments)/60; for(const seg of d.segments){ const {error} = await sb.from(TABLE).insert({ user_id:session.user.id, employee:emp, work_date:dateStr, job_name:seg.job, start_time:seg.start, end_time:seg.end, hours:minutesBetweenSafe(seg.start, seg.end)/60, ma:!!seg.ma, had_lunch:d.hadLunch, drove_truck:d.droveTruck, return_to_shop_time:d.returnToShop, paid_hours_day:paidH, ma_hours_day:maH, day_comment:d.comment||null }); if(error){ alert("Insert error: "+error.message); return; } } } alert("Submitted to database."); }catch(e){ alert("Submit error: "+(e?.message||e)); } };

// === Manager Mode ===
async function loadManagerFilters(){ const {data:empRows}=await sb.from(TABLE).select("employee").limit(10000); const emps=Array.from(new Set((empRows||[]).map(r=>r.employee).filter(Boolean))).sort((a,b)=>a.localeCompare(b)); elMgrEmployee.innerHTML=["<option value=''>Choose employee…</option>",...emps.map(e=>`<option>${e}</option>`)].join(""); const {data:dateRows}=await sb.from(TABLE).select("work_date").limit(10000); const sundays=new Set(); (dateRows||[]).forEach(r=>sundays.add(startOfWeekSunday(r.work_date))); const weekList=Array.from(sundays).sort((a,b)=>b.localeCompare(a)); elMgrWeek.innerHTML=["<option value=''>Choose week…</option>",...weekList.map(w=>`<option value='${w}'>${w}</option>`)].join(""); }
function emptyMgrWeek(){ return Array.from({length:7}, ()=>({ segments:[{job:"Shop",start:"",end:"",ma:false}], hadLunch:true, droveTruck:false, returnToShop:"", comment:"" })); }
let mgrWeekModel = emptyMgrWeek();

function renderManagerDay(model, i, dateStr){ const d=model[i]; const day=document.createElement("div"); day.className="day"; day.innerHTML=`
  <h3>${weekday(dateStr)} — ${dateStr}</h3>
  <div class="segments"></div>
  <button class="btn addSeg">+ Add Job</button>
  <div class="row small">
    <label class="inline"><input type="checkbox" class="hadLunch" ${d.hadLunch?"checked":""}> <span>Had Lunch (deduct 0.5h)</span></label>
    <label class="inline"><input type="checkbox" class="droveTruck" ${d.droveTruck?"checked":""}> <span>Drove Company Truck</span></label>
    <label>Return to Shop <input type="time" class="returnToShop" value="${d.returnToShop}" placeholder="--:-- PM"></label>
  </div>
  <label>Notes
    <textarea class="comment" placeholder="Notes">${d.comment||""}</textarea>
  </label>
  <div class="small">Segment Hours: <span class="segHours">0:00</span> • Travel (between jobs): <span class="travBetween">0:00</span> • Travel to Shop: <span class="travShop">0:00</span> • <b>Paid:</b> <span class="paid">0:00</span> • <b>MA:</b> <span class="ma">0:00</span></div>
`; elMgrDays.appendChild(day);
  const segWrap=day.querySelector(".segments");
  function renderSegments(){ segWrap.innerHTML=""; d.segments.forEach((seg,idx)=>{ const row=document.createElement("div"); row.className="segment"; row.innerHTML=`
    <div class="row">
      <label>Job / Location <input type="text" list="job-suggestions" class="job" value="${seg.job}"></label>
      <label>Start <input type="time" class="start" value="${seg.start}"></label>
      <label>End <input type="time" class="end" value="${seg.end}" placeholder="--:-- PM"></label>
      <label class="inline"><input type="checkbox" class="ma" ${seg.ma?"checked":""}> <span>MA</span></label>
      <div class="small muted">Job: <span class="jobdur">0:00</span></div>
      <button class="btn danger del">Delete</button>
    </div>`; segWrap.appendChild(row);
    const job=row.querySelector(".job"), start=row.querySelector(".start"), end=row.querySelector(".end"), ma=row.querySelector(".ma"); const dur=row.querySelector(".jobdur");
    function upd(){ dur.textContent=formatHM(minutesBetweenSafe(seg.start, seg.end)); }
    job.oninput=(e)=>{ seg.job=e.target.value; refreshJobSuggestions(); recalcManager(); };
    start.oninput=(e)=>{ seg.start=e.target.value; upd(); recalcManager(); };
    end.oninput=(e)=>{ seg.end=e.target.value; upd(); recalcManager(); };
    ma.onchange=(e)=>{ seg.ma=e.target.checked; recalcManager(); };
    row.querySelector(".del").onclick=()=>{ d.segments.splice(idx,1); if(d.segments.length===0) d.segments.push({job:"Shop",start:"",end:"",ma:false}); renderSegments(); recalcManager(); };
    upd(); }); }
  renderSegments();
  const spans={ segHours:day.querySelector(".segHours"), travBetween:day.querySelector(".travBetween"), travShop:day.querySelector(".travShop"), paid:day.querySelector(".paid"), ma:day.querySelector(".ma") }; day._spans=spans;
  day.querySelector(".addSeg").onclick=()=>{ d.segments.push({job:"",start:"",end:"",ma:false}); renderSegments(); };
  day.querySelector(".hadLunch").onchange=(e)=>{ d.hadLunch=e.target.checked; recalcManager(); };
  day.querySelector(".droveTruck").onchange=(e)=>{ d.droveTruck=e.target.checked; recalcManager(); };
  day.querySelector(".returnToShop").oninput=(e)=>{ d.returnToShop=e.target.value; recalcManager(); };
  day.querySelector(".comment").oninput=(e)=>{ d.comment=e.target.value; };
}

function renderManagerWeek(ws){ elMgrDays.innerHTML=""; for(let i=0;i<7;i++) renderManagerDay(mgrWeekModel, i, addDaysISO(ws,i)); elMgrDays.style.display=""; elMgrTotals.style.display=""; elMgrActions.style.display=""; recalcManager(); }

// === Manager totals calc ===
function recalcManager(){ let totPaid=0, totMA=0, totTrav=0, totTravShop=0; const jobMap=new Map(); for(let i=0;i<7;i++){ const container=elMgrDays.children[i]; const d=mgrWeekModel[i]; if(!container||!d) continue; const segs=d.segments; let segMins=0; for(const seg of segs){ const mins=minutesBetweenSafe(seg.start, seg.end); segMins+=mins; if(seg.job && mins>0) jobMap.set(seg.job,(jobMap.get(seg.job)||0)+mins); } const travBetween=travelBetweenJobsMinutes(segs); const last=lastEndMin(segs); let travShop=0; if(d.droveTruck && isValidTime(d.returnToShop) && last!=null) travShop=minutesBetweenSafe(`${Math.floor(last/60)}:${pad2(last%60)}`, d.returnToShop); const paid=paidMinutesDay(segs,d.hadLunch,d.droveTruck,d.returnToShop); const ma=maMinutesDay(segs); const spans=container._spans; if(spans){ spans.segHours.textContent=formatHM(segMins); spans.travBetween.textContent=formatHM(travBetween); spans.travShop.textContent=formatHM(travShop); spans.paid.textContent=formatHM(paid); spans.ma.textContent=formatHM(ma); } totPaid+=paid; totMA+=ma; totTrav+=travBetween; totTravShop+=travShop; } elMgrPaid.textContent=formatHM(totPaid); elMgrMA.textContent=formatHM(totMA); elMgrTravel.textContent=formatHM(totTrav+totTravShop); // job totals
  elMgrJobTotalsBody.innerHTML=""; const entries=Array.from(jobMap.entries()).sort((a,b)=>b[1]-a[1]); if(entries.length===0){ elMgrJobTotalsEmpty.style.display=""; } else { elMgrJobTotalsEmpty.style.display="none"; for(const [job,mins] of entries){ const tr=document.createElement("tr"); tr.innerHTML = `<td>${job||"(Unnamed Job)"}</td><td>${formatHM(mins)}</td>`; elMgrJobTotalsBody.appendChild(tr); } } }

async function mgrLoadWeek(){ const emp=elMgrEmployee.value, ws=elMgrWeek.value; if(!emp||!ws) return; const {data,error}=await sb.from(TABLE).select("*").eq("employee",emp).gte("work_date",ws).lte("work_date", addDaysISO(ws,6)).order("work_date",{ascending:true}).order("inserted_at",{ascending:true}); if(error){ alert("Load error: "+error.message); return; } mgrWeekModel=emptyMgrWeek(); const byDate=new Map(); (data||[]).forEach(r=>{ byDate.set(r.work_date, (byDate.get(r.work_date)||[]).concat([r])); }); for(let i=0;i<7;i++){ const dateStr=addDaysISO(ws,i); const rows=byDate.get(dateStr)||[]; if(rows.length===0) continue; const hadLunch=!!rows[0].had_lunch; const droveTruck=!!rows[0].drove_truck; const rts=rows[0].return_to_shop_time||""; const comment=rows[0].day_comment||""; const segs=rows.map(r=>({job:r.job_name||"", start:r.start_time||"", end:r.end_time||"", ma:!!r.ma})); mgrWeekModel[i]={ segments: segs.length?segs:[{job:"Shop",start:"",end:"",ma:false}], hadLunch, droveTruck, returnToShop:rts, comment }; } renderManagerWeek(ws); }

document.getElementById("btnSaveWeek").addEventListener("click", async ()=>{ const emp=elMgrEmployee.value, ws=elMgrWeek.value; if(!emp||!ws){ alert("Choose employee & week first."); return; } let {error:delErr}=await sb.from(TABLE).delete().eq("employee",emp).gte("work_date",ws).lte("work_date", addDaysISO(ws,6)); if(delErr){ alert("Delete error: "+delErr.message); return; } for(let i=0;i<7;i++){ const dateStr=addDaysISO(ws,i); const d=mgrWeekModel[i]; const paidH=paidMinutesDay(d.segments,d.hadLunch,d.droveTruck,d.returnToShop)/60; const maH=maMinutesDay(d.segments)/60; for(const seg of d.segments){ const {error:insErr}=await sb.from(TABLE).insert({ user_id:session.user.id, employee:emp, work_date:dateStr, job_name:seg.job, start_time:seg.start, end_time:seg.end, hours:minutesBetweenSafe(seg.start, seg.end)/60, ma:!!seg.ma, had_lunch:d.hadLunch, drove_truck:d.droveTruck, return_to_shop_time:d.returnToShop, paid_hours_day:paidH, ma_hours_day:maH, day_comment:d.comment||null }); if(insErr){ alert("Insert error: "+insErr.message); return; } } } alert("Saved."); });

document.getElementById("btnRefresh").addEventListener("click", ()=> mgrLoadWeek());

function mgrMaybeAutoLoad(){ const emp=elMgrEmployee.value, wk=elMgrWeek.value; if(emp && wk){ mgrLoadWeek(); elMgrDays.style.display=""; elMgrTotals.style.display=""; elMgrActions.style.display=""; } else { elMgrDays.style.display="none"; elMgrTotals.style.display="none"; elMgrActions.style.display="none"; elMgrDays.innerHTML=""; elMgrJobTotalsBody.innerHTML=""; elMgrPaid.textContent="0:00"; elMgrMA.textContent="0:00"; elMgrTravel.textContent="0:00"; } }
elMgrEmployee.addEventListener("change", mgrMaybeAutoLoad);
elMgrWeek.addEventListener("change", mgrMaybeAutoLoad);

// Job suggestions
async function refreshJobSuggestions(){ try{ const {data}=await sb.from(TABLE).select("job_name").limit(5000); const names=Array.from(new Set((data||[]).map(r=>r.job_name).filter(Boolean))).sort((a,b)=>a.localeCompare(b)); const dl=document.getElementById("job-suggestions"); if(dl) dl.innerHTML=names.map(n=>`<option value="${n}">`).join(""); }catch(e){} }

// Init
window.addEventListener("DOMContentLoaded", async ()=>{ try{ ensureSupabaseLoaded(); elWeekStart.value=startOfWeekSunday(); renderWeek(elDays, weekModel, elWeekStart.value); await refreshAuthAndRole(); refreshJobSuggestions(); }catch(e){ showAuthError(String(e.message||e)); } });
