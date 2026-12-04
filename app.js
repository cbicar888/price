let D=null, EV=[], gStart=null, quote="", hasWarn=false, soldOut=false;
const BUF_MS=2*36e5; // 還車後 2 小時清潔整備緩衝
const DEF_GAS="https://google.com";
const fmt=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const fmtT=t=>{ let s=String(t||"0000").replace(":","").padStart(4,"0"); return `${s.slice(0,2)}:${s.slice(2,4)}`; };
const codeOf=c=>c[2].split("/")[1]||c[2];
const dayType=ds=>D.cny.includes(ds)?"cny":D.hol.includes(ds)?"hol":[0,5,6].includes(new Date(ds+"T12:00:00").getDay())?"wknd":"wkdy";

function cnyDisc(days){
  let now=fmt(new Date());
  for(let p of (D.cny_rules?.periods||[])) if(now>=p.start&&now<=p.end){
    let t=[...p.tiers].sort((a,b)=>b.min_days-a.min_days).find(x=>days>=x.min_days);
    if(t) return {rate:t.rate, label:`${p.label} ${Math.round(t.rate*100)}折`};
  }
  return {rate:1,label:""};
}

function chkHr(ds,ts,lbl){
  let r=D.cny_rules||{};
  if((r.closed_dates||[]).includes(ds)) return `${lbl} (${ds}) 為春節公休日，門市全天不營業`;
  let end=(r.early_close_dates||[]).includes(ds)?(r.early_close_time||"17:00"):(dayType(ds)==="wkdy"?D.hours.weekday[1]:D.hours.weekend_holiday[1]);
  return (ts<"09:00"||ts>end)?`${lbl} (${ds} ${ts}) 超出當日營業時間 (09:00–${end})`:"";
}

function calc(){
  if(!D) return;
  let c=D.cars[car.value], isLux=c[0].startsWith("豪華"), km=c[10]||(isLux?300:400), over=c[11]||(isLux?10:5), ded=isLux?"5萬":"3萬";
  let s=new Date(`${sD.value}T${sT.value}`), e=new Date(`${eD.value}T${eT.value}`), hrs=Math.ceil((e-s)/36e5);
  if(isNaN(hrs)||hrs<=0){
    desc.textContent="請確認取還時間（還車需晚於取車）"; det.textContent=""; tot.textContent="$0";
    warnBox.style.display="none"; stockMsg.innerHTML=""; copyBtn.style.display="none"; return renderGantt();
  }
  let days=Math.ceil(hrs/24), cnt={wkdy:0,wknd:0,hol:0,cny:0}, cur=new Date(s);
  for(let i=0;i<days;i++){ cnt[dayType(fmt(cur))]++; cur.setDate(cur.getDate()+1); }
  let inCny=cnt.cny>0||dayType(fmt(e))==="cny", disc=cnyDisc(days), sp=cnt.hol>0||cnt.cny>0, cnyU=Math.round(c[6]*disc.rate);
  let sum=(!sp&&days>=7)?c[8]*days:(!sp&&days>=3)?c[7]*days:(cnt.wkdy*c[3]+cnt.wknd*c[4]+cnt.hol*c[5]+cnt.cny*cnyU);

  let warns=[chkHr(sD.value,sT.value,"取車時間"), chkHr(eD.value,eT.value,"還車時間")].filter(Boolean);
  if(inCny&&days<3&&fmt(new Date())<(D.cny_rules?.open_short_date||"2027-02-01"))
    warns.push("春節期間（2027/02/03～02/10）目前僅開放 3 天(含)以上預訂，2027/02/01 起才開放 1～2 日單租");

  let plates=D.fleet?.[codeOf(c)]||[], free=plates.filter(p=>!EV.some(v=>v.plate===p&&v.s<new Date(+e+BUF_MS)&&v.eb>s));
  soldOut=plates.length>0&&!free.length;
  stockMsg.innerHTML=plates.length?(soldOut?`<div class="warn">🚫 <strong>庫存已滿</strong>：${c[1]} 共 ${plates.length} 台於此時段皆已出租（含2小時整備緩衝），請更換車型或調整日期！</div>`:`<div class="ok">✅ <strong>尚有空車（剩 ${free.length}/${plates.length} 台）</strong>：可排車牌 ${free.join("、")}</div>`):"";

  hasWarn=warns.length>0;
  warnBox.innerHTML=hasWarn?"⚠️ <strong>提醒事項：</strong><br>• "+warns.join("<br>• "):"";
  warnBox.style.display=hasWarn?"block":"none";
  copyBtn.style.display=soldOut?"none":"inline-block";

  let parts=(!sp&&days>=7)?[`7天以上優惠價($${c[8].toLocaleString()}/日)`]:(!sp&&days>=3)?[`3天以上優惠價($${c[7].toLocaleString()}/日)`]:[
    cnt.wkdy&&`平日${cnt.wkdy}天($${c[3].toLocaleString()})`, cnt.wknd&&`假日${cnt.wknd}天($${c[4].toLocaleString()})`,
    cnt.hol&&`連假${cnt.hol}天($${c[5].toLocaleString()})`, cnt.cny&&`春節${cnt.cny}天($${cnyU.toLocaleString()}${disc.label?`・${disc.label}`:""})`
  ].filter(Boolean);

  let ins=`限駛${km}km/日(超額$${over}/km)｜附自負額$${ded}丙式險`;
  desc.innerHTML=`${c[1]} ｜ 共 ${days} 天 <small style="font-weight:400;color:#64748b">(總計 ${hrs} 小時)</small>`;
  det.innerHTML=`${parts.join(" ＋ ")}<br><span style="color:#475569">${ins}</span>`;
  tot.textContent=`$${sum.toLocaleString()}`;
  quote=`【租車報價單】\n車型：${c[1]}\n取車：${sD.value} ${sT.value}\n還車：${eD.value} ${eT.value}\n天數：共 ${days} 天（${parts.join("＋")}）\n總金額：$${sum.toLocaleString()}\n方案內容：${ins}（不附安心服務）${inCny&&D.cny_rules?.notice_text?"\n"+D.cny_rules.notice_text:""}`;
  renderGantt();
}

function cp(){
  if(soldOut) return alert("該車型此時段已無空車，無法複製報價！");
  if(hasWarn&&!confirm("目前試算時間或天數有違反門市規則的警告，確定仍要複製報價嗎？")) return;
  navigator.clipboard.writeText(quote).then(()=>{ let o=copyBtn.textContent; copyBtn.textContent="已複製！"; setTimeout(()=>copyBtn.textContent=o,1200); });
}

function renderGantt(){
  if(!D?.fleet) return;
  let dates=[...Array(14)].map((_,i)=>{ let d=new Date(gStart||new Date()); d.setDate(d.getDate()+i); return d; });
  let wd=["日","一","二","三","四","五","六"], selP=new Set(D.fleet[codeOf(D.cars[car.value])]||[]);
  let rS=sD.value&&sT.value?new Date(`${sD.value}T${sT.value}`):null, rE=eD.value&&eT.value?new Date(`${eD.value}T${eT.value}`):null;

  let h=`<thead><tr><th class="sticky">車牌 / 車型</th>`+dates.map(d=>{
    let ds=fmt(d), sel=sD.value&&eD.value&&ds>=sD.value&&ds<=eD.value;
    return `<th class="${sel?'cell-sel':''}">${d.getMonth()+1}/${d.getDate()}<br>(${wd[d.getDay()]})</th>`;
  }).join("")+`</tr></thead><tbody>`;

  D.cars.forEach(c=>{
    let name=c[1].replace(/^(TOYOTA|LEXUS|Benz) /,"");
    (D.fleet[codeOf(c)]||[]).forEach(p=>{
      h+=`<tr class="${selP.has(p)?'hl':''}"><td class="sticky">${p}<br><small style="font-weight:400;color:#64748b">${name}</small></td>`;
      dates.forEach(d=>{
        let ds=fmt(d), dS=new Date(`${ds}T00:00:00`), dE=new Date(`${ds}T23:59:59`);
        let evs=EV.filter(v=>v.plate===p&&v.s<=dE&&v.eb>=dS);
        let sel=(sD.value&&eD.value&&ds>=sD.value&&ds<=eD.value)?"cell-sel":"";
        if(!evs.length) return h+=`<td class="cell-free ${sel}">空</td>`;

        let tip=evs.map(x=>`${x.c} (${x.sD} ${x.sT} ~ ${x.eD} ${x.eT}，含緩衝至 ${x.ebT})`).join(" / ");
        let wS=(rS&&rE&&ds>=sD.value&&ds<=eD.value)?(rS>dS?rS:dS):dS;
        let wE=(rS&&rE&&ds>=sD.value&&ds<=eD.value)?(new Date(+rE+BUF_MS)<dE?new Date(+rE+BUF_MS):dE):dE;
        let conflict=evs.some(v=>v.s<wE&&v.eb>wS);
        let lbl=evs.map(x=>x.eD===ds?`${x.eT}還<br><small>(${x.ebT}可)</small>`:x.sD===ds?`${x.sT}取`:"已租").join("<br>");
        h+=`<td class="${conflict?'cell-busy':'cell-free'} ${sel}" title="${tip}">${conflict?lbl:`空<br><small>${lbl}</small>`}</td>`;
      });
      h+=`</tr>`;
    });
  });
  ganttTbl.innerHTML=h+`</tbody>`;
}

const shiftGantt=n=>{ gStart.setDate(gStart.getDate()+n); renderGantt(); };
const resetGantt=()=>{ gStart=sD.value?new Date(sD.value+"T00:00:00"):new Date(); renderGantt(); };

fetch("price.json?v="+Date.now()).then(r=>r.json()).then(async data=>{
  D=data;
  let r=D.cny_rules, now=fmt(new Date());
  if(r&&now<r.open_short_date){
    let ac=(r.periods||[]).find(p=>now>=p.start&&now<=p.end);
    cnyBanner.textContent=`${ac?`🎉 目前適用【${ac.label}】：春節租滿3天起享優惠！`:"📢 春節期間目前僅開放 3 天(含)以上預訂，"}（2027/02/01 起開放 1～2 日短租）`;
    cnyBanner.style.display="block";
  }
  D.cars.forEach((c,i)=>{
    car.add(new Option(c[1],i));
    tb.innerHTML+=`<tr onclick="car.value=${i};calc();scrollTo({top:0,behavior:'smooth'})"><td>${c[0]}</td><td>${c[1]}</td><td>${c[2]}</td><td>$${c[6].toLocaleString()}</td><td>$${c[3].toLocaleString()}</td><td>$${c[4].toLocaleString()}</td><td>$${c[5].toLocaleString()}</td><td>$${c[7].toLocaleString()}</td><td>$${c[8].toLocaleString()}</td><td>$${c[9].toLocaleString()}</td></tr>`;
  });
  let t=new Date(), n=new Date(t); n.setDate(t.getDate()+1);
  sD.value=fmt(t); eD.value=fmt(n); gStart=new Date(t.getFullYear(),t.getMonth(),t.getDate());
  calc();
  let gasUrl=(D.gas_url&&D.gas_url.includes("/macros/"))?D.gas_url:DEF_GAS;
  try{
    let raw=await (await fetch(gasUrl)).json(), list=Array.isArray(raw)?raw:(raw.events||raw.data||[]);
    EV=list.map(v=>{
      let c=String(v.customer||v.title||""), desc=String(v.description||"");
      if(/取消|驗車|看診|生日/.test(c)) return null;
      let rawP=String(v.plate||c).toUpperCase().replace("-","");
      let plate=D.plate_alias?.[rawP]||rawP;
      if(!plate||!v.startYMD||!v.endYMD) return null;
      let sT=fmtT(v.startTime), eT=fmtT(v.endTime);
      let s=new Date(`${v.startYMD}T${sT}:00`), e=new Date(`${v.endYMD}T${eT}:00`);
      if(isNaN(s)||isNaN(e)) return null;
      let eb=new Date(+e+BUF_MS);
      return {plate,c,s,e,eb,sD:v.startYMD,sT,eD:v.endYMD,eT,ebT:eb.toTimeString().slice(0,5)};
    }).filter(Boolean);
    syncStat.textContent=`(已同步 ${EV.length} 筆有效排程)`;
    calc();
  }catch{ syncStat.textContent="(日曆同步失敗，請檢查 GAS 權限)"; }
});
