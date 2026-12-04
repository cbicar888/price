let D, EVENTS=[], ganttStart=null, msg="", fmt=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;

function parseEventRange(ev){
  let st=(ev.startTime||"0000").padStart(4,"0"), et=(ev.endTime||"2359").padStart(4,"0");
  let s=new Date(`${ev.startYMD}T${st.slice(0,2)}:${st.slice(2,4)}:00`);
  let e=new Date(`${ev.endYMD}T${et.slice(0,2)}:${et.slice(2,4)}:00`);
  if(e<=s) e=new Date(s.getTime()+36e5);
  return {s,e};
}

function normalizeEvents(rawEvents){
  let alias=(D&&D.plate_alias)||{};
  let knownPlates=new Set(Object.values((D&&D.fleet)||{}).flat());
  let out=[];
  (rawEvents||[]).forEach(ev=>{
    let rawP=(ev.plate||"").trim(), cust=(ev.customer||"").trim();
    if(rawP.includes("取消")||cust.includes("取消")) return;
    let matched=null;
    for(let p of knownPlates){ if(rawP.includes(p)){matched=p;break;} }
    if(!matched){ for(let [k,v] of Object.entries(alias)){ if(rawP.includes(k)){matched=v;break;} } }
    if(!matched) return;
    let {s,e}=parseEventRange(ev);
    out.push({
      plate:matched, rawPlate:rawP, s, e,
      startYMD:ev.startYMD, endYMD:ev.endYMD,
      startTime:(ev.startTime||"").replace(/^(\d{2})(\d{2})$/,"$1:$2"),
      endTime:(ev.endTime||"").replace(/^(\d{2})(\d{2})$/,"$1:$2"),
      customer:cust||rawP
    });
  });
  return out;
}

fetch("price.json?t="+Date.now()).then(r=>r.json()).then(d=>{
  D=d;
  if(D.cny_rules && D.cny_rules.notice_text){
    cnyBanner.textContent=D.cny_rules.notice_text;
    cnyBanner.style.display="block";
  }
  D.cars.forEach((c,i)=>{
    car.innerHTML+=`<option value="${i}">${c[1]}</option>`;
    tb.innerHTML+=`<tr onclick="car.value=${i};calc()"><td>${c[0]}</td><td>${c[1]}</td><td>${c[2]}</td><td>$${c[6]}</td><td>$${c[3]}</td><td>$${c[4]}</td><td>$${c[5]}</td><td>$${c[7]}</td><td>$${c[8]}</td><td>$${c[9].toLocaleString()}</td></tr>`;
  });
  let t=new Date(); sD.value=fmt(t); ganttStart=new Date(t.getFullYear(),t.getMonth(),t.getDate());
  t.setDate(t.getDate()+1); eD.value=fmt(t);
  [car,sD,sT,eD,eT].forEach(e=>e.onchange=()=>{if(e===sD&&sD.value)ganttStart=new Date(sD.value+"T00:00:00");calc();});
  calc();

  if(D.gas_url){
    fetch(D.gas_url).then(r=>r.json()).then(g=>{
      EVENTS=normalizeEvents(g.events||[]);
      syncStat.textContent=`(已同步 ${EVENTS.length} 筆有效排程)`;
      syncStat.style.color="#16a34a";
      calc();
    }).catch(()=>{
      syncStat.textContent="(日曆連線失敗，暫無法檢查庫存)";
      syncStat.style.color="#dc2626";
    });
  }
});

function getModelCode(c){return (c[2].split("/")[1]||"").trim();}

function checkStock(code, reqS, reqE){
  let plates=(D.fleet&&D.fleet[code])||[];
  if(!plates.length) return {known:false};
  let free=[], busy=[];
  plates.forEach(p=>{
    let conflicts=EVENTS.filter(ev=>ev.plate===p && ev.s<reqE && ev.e>reqS);
    if(conflicts.length===0) free.push(p);
    else busy.push({plate:p, conflicts});
  });
  return {known:true, total:plates.length, free, busy};
}

function shiftGantt(delta){ if(!ganttStart)ganttStart=new Date(); ganttStart.setDate(ganttStart.getDate()+delta); renderGantt(); }
function resetGantt(){ ganttStart=sD.value?new Date(sD.value+"T00:00:00"):new Date(); renderGantt(); }

function renderGantt(){
  if(!D||!D.fleet) return;
  let dates=[], base=ganttStart||new Date(), wdNames=["日","一","二","三","四","五","六"];
  for(let i=0;i<14;i++){ let d=new Date(base); d.setDate(base.getDate()+i); dates.push(d); }
  let selPlates=new Set((D.fleet[getModelCode(D.cars[car.value])])||[]);

  let html=`<thead><tr><th class="sticky">車牌 / 車型</th>`;
  dates.forEach(d=>{
    let ds=fmt(d), isSel=(sD.value && eD.value && ds>=sD.value && ds<=eD.value);
    html+=`<th class="${isSel?'cell-sel':''}">${d.getMonth()+1}/${d.getDate()}<br><small>(${wdNames[d.getDay()]})</small></th>`;
  });
  html+=`</tr></thead><tbody>`;

  D.cars.forEach(c=>{
    let code=getModelCode(c), shortName=c[1].replace("TOYOTA ","").replace("LEXUS ","").replace("Benz ","");
    (D.fleet[code]||[]).forEach(p=>{
      html+=`<tr class="${selPlates.has(p)?'hl':''}"><td class="sticky">${p}<br><small style="font-weight:400;color:#64748b">${shortName}</small></td>`;
      dates.forEach(d=>{
        let ds=fmt(d), dayS=new Date(ds+"T00:00:00"), dayE=new Date(ds+"T23:59:59");
        let evs=EVENTS.filter(ev=>ev.plate===p && ev.s<=dayE && ev.e>=dayS);
        let isSel=(sD.value && eD.value && ds>=sD.value && ds<=eD.value);
        if(evs.length){
          let tip=evs.map(x=>`${x.customer} (${x.startYMD} ${x.startTime} ~ ${x.endYMD} ${x.endTime})`).join(" / ");
          html+=`<td class="cell-busy ${isSel?'cell-sel':''}" title="${tip}">已租</td>`;
        }else{
          html+=`<td class="cell-free ${isSel?'cell-sel':''}">空</td>`;
        }
      });
      html+=`</tr>`;
    });
  });
  ganttTbl.innerHTML=html+`</tbody>`;
}

function getCnyRate(todayStr, totalDays){
  let R=D.cny_rules;
  if(!R) return {rate:1, blocked:false};
  let p=(R.periods||[]).find(x=>todayStr>=x.start && todayStr<=x.end);
  if(p){
    let hit=[...p.tiers].sort((a,b)=>b.min_days-a.min_days).find(t=>totalDays>=t.min_days);
    return hit ? {rate:hit.rate, blocked:false} : {rate:1, blocked:true};
  }
  if(R.open_short_date && todayStr<R.open_short_date && totalDays<3) return {rate:1, blocked:true};
  return {rate:1, blocked:false};
}

function checkBizHours(dateStr, timeStr, label, CNY, HOL){
  if(!dateStr || !timeStr) return "";
  let R=D.cny_rules||{}, closed=new Set(R.closed_dates||[]), early=new Set(R.early_close_dates||[]);
  if(closed.has(dateStr)) return `${label}（${dateStr}）為初一門市公休，無法辦理${label.slice(0,2)}，請調整日期。`;
  let H=D.hours||{weekday:["09:00","17:00"], weekend_holiday:["09:00","20:00"]};
  let d=new Date(dateStr+"T00:00:00"), w=d.getDay(), openT, closeT, dayType;
  if(CNY.has(dateStr)||HOL.has(dateStr)||w===0||w>4){
    [openT,closeT]=H.weekend_holiday; dayType=CNY.has(dateStr)?"春節":HOL.has(dateStr)?"連假":"假日";
  }else{
    [openT,closeT]=H.weekday; dayType="平日";
  }
  if(early.has(dateStr)){ closeT=R.early_close_time||"17:00"; dayType="春節特殊營業日"; }
  if(timeStr<openT || timeStr>closeT) return `${label}（${dateStr}，${dayType}）營業時間為 ${openT}–${closeT}，目前選擇 ${timeStr} 超出服務時段，請調整時間。`;
  return "";
}

function calc(){
  let c=D.cars[car.value], s=new Date(`${sD.value}T${sT.value||"00:00"}`), e=new Date(`${eD.value}T${eT.value||"00:00"}`);
  let diffMs=e-s, days=Math.ceil(diffMs/864e5);
  warnBox.style.display="none"; warnBox.innerHTML="";
  stockBox.style.display="none"; stockBox.innerHTML="";
  cpBtn.style.display="inline-block";

  if(isNaN(diffMs)||diffMs<=0){det.innerHTML="⚠️ 還車時間須晚於取車時間";tot.textContent="$0";msg="";renderGantt();return;}
  let hrs=Math.round(diffMs/36e5*10)/10, wd=0,we=0,ho=0,cn=0,CNY=new Set(D.cny),HOL=new Set(D.hol);
  for(let i=0;i<days;i++){let d=new Date(s);d.setDate(s.getDate()+i);let ds=fmt(d),w=d.getDay();CNY.has(ds)?cn++:HOL.has(ds)?ho++:(w==0||w>4)?we++:wd++;}
  
  let sum=0, desc="", ded=c[0].startsWith("豪華")?"5萬":"3萬", warns=[], todayStr=fmt(new Date()), R=D.cny_rules||{};
  if(cn>0){
    let cnyInfo=getCnyRate(todayStr, days), cnyUnit=Math.round(c[6]*cnyInfo.rate);
    sum=wd*c[3]+we*c[4]+ho*c[5]+cn*cnyUnit;
    let cnyLabel=cnyInfo.rate<1?`春節${cn}天($${c[6]}×${Math.round(cnyInfo.rate*100)}%=$${cnyUnit})`:`春節${cn}天($${cnyUnit})`;
    desc=[wd?`平日${wd}天($${c[3]})`:"",we?`假日${we}天($${c[4]})`:"",ho?`連假${ho}天($${c[5]})`:"",cnyLabel].filter(Boolean).join(" + ");
    if(cnyInfo.blocked) warns.push(`目前尚未開放春節 1～2 日單租（${R.open_short_date||"2/1"} 起開放原價起租），下方金額僅供原價參考。`);
    if(R.notice_text) warns.push(R.notice_text);
  }else if(days>=7&&!ho){ sum=days*c[8];desc=`7天以上優惠：${days}天×$${c[8]}`; }
  else if(days>=3&&!ho){ sum=days*c[7];desc=`3天以上優惠：${days}天×$${c[7]}`; }
  else{ sum=wd*c[3]+we*c[4]+ho*c[5]; desc=[wd?`平日${wd}天($${c[3]})`:"",we?`假日${we}天($${c[4]})`:"",ho?`連假${ho}天($${c[5]})`:""].filter(Boolean).join(" + "); }

  if(EVENTS.length){
    let st=checkStock(getModelCode(c), s, e);
    if(st.known){
      if(st.free.length===0){
        let detail=st.busy.map(b=>`${b.plate}（${b.conflicts[0].startYMD} ${b.conflicts[0].startTime}～${b.conflicts[0].endYMD} ${b.conflicts[0].endTime} 已出租）`).join("、");
        stockBox.className="warn";
        stockBox.innerHTML=`🚫 <b>無庫存（已滿檔）</b>：${c[1]} 共 ${st.total} 台在所選時段皆已出租，沒辦法接單！<br><small>佔用明細：${detail}</small>`;
        stockBox.style.display="block"; cpBtn.style.display="none";
      }else{
        stockBox.className="ok";
        stockBox.innerHTML=`✅ <b>尚有空車（剩 ${st.free.length} / ${st.total} 台）</b>：可排車牌 <b>${st.free.join("、")}</b>`;
        stockBox.style.display="block";
      }
    }
  }

  let w1=checkBizHours(sD.value, sT.value, "取車日", CNY, HOL), w2=checkBizHours(eD.value, eT.value, "還車日", CNY, HOL);
  if(w1) warns.push(w1); if(w2) warns.push(w2);
  if(warns.length){ warnBox.innerHTML=[...new Set(warns)].join("<br>"); warnBox.style.display="block"; }

  det.innerHTML=`<b>${c[1]}</b>｜共 ${days} 天 <small style="color:#64748b">(總計 ${hrs} 小時)</small><br>${desc}<br><small>限駛${c[10]}km/日(超額$${c[11]}/km)｜附自負額$${ded}丙式險</small>`;
  tot.textContent="$"+sum.toLocaleString();
  let copyNotice=(cn>0)?`\n⚠️ 春節特別提醒：除夕(2/5)及初二(2/7)最晚取還車至 17:00，初一(2/6)全天公休。`:"";
  msg=`【租車報價】${c[1]}\n取車：${sD.value} ${sT.value}\n還車：${eD.value} ${eT.value}\n租期：共 ${days} 天 (${hrs} 小時)\n明細：${desc}\n總金額：$${sum.toLocaleString()}\n※限駛${c[10]}km/日(超額$${c[11]}/km)，附自負額$${ded}丙式險(不附安心服務)${copyNotice}`;
  renderGantt();
}
function cp(){if(msg)navigator.clipboard.writeText(msg).then(()=>alert("已複製報價！"));}
