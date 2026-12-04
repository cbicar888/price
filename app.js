let D = null, EV = [], gStart = null, quote = "", hasWarn = false, soldOut = false;
const BUF = 2 * 36e5, DEF_GAS = "https://google.com";
const pad = n => String(n).padStart(2, "0");
const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtT = t => { let s = String(t || "0000").replace(":", "").padStart(4, "0"); return `${s.slice(0, 2)}:${s.slice(2, 4)}`; };
const codeOf = c => c[2].split("/")[1] || c[2];
const dayType = ds => D.cny.includes(ds) ? "cny" : D.hol.includes(ds) ? "hol" : [0, 5, 6].includes(new Date(ds + "T12:00:00").getDay()) ? "wknd" : "wkdy";

function cnyDisc(days) {
  let now = fmt(new Date()), p = (D.cny_rules?.periods || []).find(x => now >= x.start && now <= x.end);
  let t = p && [...p.tiers].sort((a, b) => b.min_days - a.min_days).find(x => days >= x.min_days);
  let pct = t ? Math.round(t.rate * 100) : 100;
  return t ? { rate: t.rate, label: `${p.label} ${pct % 10 === 0 ? pct / 10 : pct}折` } : { rate: 1, label: "" };
}

function chkHr(ds, ts, lbl) {
  let r = D.cny_rules || {};
  if ((r.closed_dates || []).includes(ds)) return `${lbl} (${ds}) 為春節公休日，門市全天不營業`;
  let end = (r.early_close_dates || []).includes(ds) ? (r.early_close_time || "17:00") : (dayType(ds) === "wkdy" ? D.hours.weekday[1] : D.hours.weekend_holiday[1]);
  return (ts < "09:00" || ts > end) ? `${lbl} (${ds} ${ts}) 超出當日營業時間 (09:00–${end})` : "";
}

function calc() {
  if (!D) return;
  let c = D.cars[car.value], isLux = c[0].startsWith("豪華");
  let s = new Date(`${sD.value}T${sT.value}`), e = new Date(`${eD.value}T${eT.value}`), hrs = Math.ceil((e - s) / 36e5);

  if (isNaN(hrs) || hrs <= 0) {
    desc.textContent = "請確認取還時間（還車需晚於取車）"; det.textContent = ""; tot.textContent = "$0";
    cnyBanner.style.display = warnBox.style.display = copyBtn.style.display = "none"; stockMsg.innerHTML = "";
    return renderGantt();
  }

  let days = Math.ceil(hrs / 24), cnt = { wkdy: 0, wknd: 0, hol: 0, cny: 0 }, cur = new Date(s);
  for (let i = 0; i < days; i++, cur.setDate(cur.getDate() + 1)) cnt[dayType(fmt(cur))]++;

  let hasCny = cnt.cny > 0, inCny = hasCny || dayType(fmt(e)) === "cny", disc = cnyDisc(days);
  let r = D.cny_rules, now = fmt(new Date()), ac = r?.periods?.find(p => now >= p.start && now <= p.end);
  if (inCny && r && now < r.open_short_date) {
    cnyBanner.textContent = `${ac ? `🎉 目前適用【${ac.label}】：春節租滿3天起享優惠！` : "📢 春節期間目前僅開放 3 天(含)以上預訂，"}（2027/02/01 起開放 1～2 日短租）`;
    cnyBanner.style.display = "block";
  } else cnyBanner.style.display = "none";

  // 1. 含春節：平假日退回原平假日價，不適用長天期優惠
  // 2. 不含春節（一般連假或平假日）：滿3/7天時，夾帶之平假日套用3/7天起優惠價，連假照算
  let normDays = cnt.wkdy + cnt.wknd;
  let longU = !hasCny ? (days >= 7 ? c[8] : days >= 3 ? c[7] : 0) : 0;
  let cnyU = Math.round(c[6] * disc.rate);
  let sum = (longU ? normDays * longU : cnt.wkdy * c[3] + cnt.wknd * c[4]) + cnt.hol * c[5] + cnt.cny * cnyU;

  let warns = [chkHr(sD.value, sT.value, "取車時間"), chkHr(eD.value, eT.value, "還車時間")].filter(Boolean);
  if (inCny && days < 3 && now < (r?.open_short_date || "2027-02-01"))
    warns.push("春節期間（2027/02/03～02/10）目前僅開放 3 天(含)以上預訂，2027/02/01 起才開放 1～2 日單租");

  let plates = D.fleet?.[codeOf(c)] || [], reqEB = new Date(+e + BUF);
  let free = plates.filter(p => !EV.some(v => v.plate === p && v.s < reqEB && v.eb > s));
  soldOut = plates.length > 0 && !free.length;

  stockMsg.innerHTML = plates.length ? (soldOut
    ? `<div class="warn">🚫 <strong>庫存已滿</strong>：${c[1]} 共 ${plates.length} 台於此時段皆已出租（含2小時整備緩衝），請更換車型或調整日期！</div>`
    : `<div class="ok">✅ <strong>尚有空車（剩 ${free.length}/${plates.length} 台）</strong>：可排車牌 ${free.join("、")}</div>`) : "";

  hasWarn = warns.length > 0;
  warnBox.innerHTML = hasWarn ? "⚠️ <strong>提醒事項：</strong><br>• " + warns.join("<br>• ") : "";
  warnBox.style.display = hasWarn ? "block" : "none";
  copyBtn.style.display = soldOut ? "none" : "inline-block";

  let parts = [
    ...(longU && normDays ? [`${days >= 7 ? "7" : "3"}天起優惠${normDays}天($${longU.toLocaleString()})`] : [
      cnt.wkdy && `平日${cnt.wkdy}天($${c[3].toLocaleString()})`,
      cnt.wknd && `假日${cnt.wknd}天($${c[4].toLocaleString()})`
    ]),
    cnt.hol && `連假${cnt.hol}天($${c[5].toLocaleString()})`,
    cnt.cny && `春節${cnt.cny}天($${cnyU.toLocaleString()}${disc.label ? `・${disc.label}` : ""})`
  ].filter(Boolean);

  let ins = `限駛${c[10] || (isLux ? 300 : 400)}km/日(超額$${c[11] || (isLux ? 10 : 5)}/km)｜附自負額$${isLux ? "5萬" : "3萬"}丙式車體險${isLux ? "（不附安心服務；本國籍提供吉時保、外籍加購 KLOOK 保險）" : ""}`;

  desc.innerHTML = `${c[1]} ｜ 共 ${days} 天 <small style="font-weight:400;color:#64748b">(總計 ${hrs} 小時)</small>`;
  det.innerHTML = `${parts.join(" ＋ ")}<br><span style="color:#475569">${ins}</span>`;
  tot.textContent = `$${sum.toLocaleString()}`;
  quote = ["【租車報價單】", `車型：${c[1]}`, `取車：${sD.value} ${sT.value}`, `還車：${eD.value} ${eT.value}`, `天數：共 ${days} 天（${parts.join("＋")}）`, `總金額：$${sum.toLocaleString()}`, `方案內容：${ins}`, inCny && r?.notice_text].filter(Boolean).join("\n");
  renderGantt();
}

function cp() {
  if (soldOut) return alert("該車型此時段已無空車，無法複製報價！");
  if (hasWarn && !confirm("目前試算時間或天數有違反門市規則的警告，確定仍要複製報價嗎？")) return;
  navigator.clipboard.writeText(quote).then(() => { let o = copyBtn.textContent; copyBtn.textContent = "已複製！"; setTimeout(() => copyBtn.textContent = o, 1200); });
}

function renderGantt() {
  if (!D?.fleet) return;
  let dates = [...Array(14)].map((_, i) => { let d = new Date(gStart || new Date()); d.setDate(d.getDate() + i); return d; });
  let wd = ["日", "一", "二", "三", "四", "五", "六"], selP = new Set(D.fleet[codeOf(D.cars[car.value])] || []);
  let rS = new Date(`${sD.value}T${sT.value}`), rE = new Date(`${eD.value}T${eT.value}`), hasR = !isNaN(rS) && !isNaN(rE) && rE > rS;

  let h = `<thead><tr><th class="sticky">車牌 / 車型</th>` + dates.map(d => `<th class="${sD.value && eD.value && fmt(d) >= sD.value && fmt(d) <= eD.value ? 'cell-sel' : ''}">${d.getMonth() + 1}/${d.getDate()}<br>(${wd[d.getDay()]})</th>`).join("") + `</tr></thead><tbody>`;
  D.cars.forEach(c => (D.fleet[codeOf(c)] || []).forEach(p => {
    h += `<tr class="${selP.has(p) ? 'hl' : ''}"><td class="sticky">${p}<br><small style="font-weight:400;color:#64748b">${c[1].replace(/^(TOYOTA|LEXUS|Benz) /, "")}</small></td>`;
    dates.forEach(d => {
      let ds = fmt(d), dS = new Date(`${ds}T00:00:00`), dE = new Date(`${ds}T23:59:59`);
      let evs = EV.filter(v => v.plate === p && v.s <= dE && v.eb >= dS), inSel = hasR && ds >= sD.value && ds <= eD.value, selC = inSel ? "cell-sel" : "";
      if (!evs.length) return h += `<td class="cell-free ${selC}">空</td>`;

      let wS = inSel ? (rS > dS ? rS : dS) : dS, wE = inSel ? (new Date(+rE + BUF) < dE ? new Date(+rE + BUF) : dE) : dE;
      let busy = evs.some(v => v.s < wE && v.eb > wS);
      let tip = evs.map(x => `${x.c} (${x.sD} ${x.sT}~${x.eD} ${x.eT}，整備至 ${x.ebD} ${x.ebT})`).join(" / ");
      let lbl = evs.map(x => x.eD === ds ? `${x.eT}還<br><small>(${x.ebT}可)</small>` : x.ebD === ds ? `整備中<br><small>(${x.ebT}可)</small>` : x.sD === ds ? `${x.sT}取` : "已租").join("<br>");
      h += `<td class="${busy ? 'cell-busy' : 'cell-free'} ${selC}" title="${tip}">${busy ? lbl : `空<br><small>${lbl}</small>`}</td>`;
    });
    h += `</tr>`;
  }));
  ganttTbl.innerHTML = h + `</tbody>`;
}

const shiftGantt = n => { gStart.setDate(gStart.getDate() + n); renderGantt(); };
const resetGantt = () => { gStart = sD.value ? new Date(sD.value + "T00:00:00") : new Date(); renderGantt(); };

fetch("price.json?v=" + Date.now()).then(r => r.json()).then(async data => {
  D = data;
  D.cars.forEach((c, i) => {
    car.add(new Option(c[1], i));
    tb.innerHTML += `<tr onclick="car.value=${i};calc();scrollTo({top:0,behavior:'smooth'})"><td>${c[0]}</td><td>${c[1]}</td><td>${c[2]}</td><td>$${c[6].toLocaleString()}</td><td>$${c[3].toLocaleString()}</td><td>$${c[4].toLocaleString()}</td><td>$${c[5].toLocaleString()}</td><td>$${c[7].toLocaleString()}</td><td>$${c[8].toLocaleString()}</td><td>$${c[9].toLocaleString()}</td></tr>`;
  });

  let t = new Date(), n = new Date(t); n.setDate(t.getDate() + 1);
  sD.value = fmt(t); eD.value = fmt(n); gStart = new Date(t.getFullYear(), t.getMonth(), t.getDate()); calc();

  let aliases = { YS5632: "YC5632", ...(D.plate_alias || {}) };
  try {
    let raw = await (await fetch(D.gas_url?.includes("/macros/") ? D.gas_url : DEF_GAS)).json();
    EV = (Array.isArray(raw) ? raw : (raw.events || raw.data || [])).map(v => {
      let c = String(v.customer || ""), rawP = String(v.plate || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), plate = aliases[rawP] || rawP;
      if (/取消|驗車|看診|生日/.test(c) || !plate || !v.startYMD || !v.endYMD) return null;
      let sT = fmtT(v.startTime), eT = fmtT(v.endTime), s = new Date(`${v.startYMD}T${sT}:00`), e = new Date(`${v.endYMD}T${eT}:00`);
      if (isNaN(s) || isNaN(e)) return null;
      let eb = new Date(+e + BUF);
      return { plate, c, s, e, eb, sD: v.startYMD, sT, eD: v.endYMD, eT, ebD: fmt(eb), ebT: `${pad(eb.getHours())}:${pad(eb.getMinutes())}` };
    }).filter(Boolean);
    syncStat.textContent = `(已同步 ${EV.length} 筆有效排程)`; calc();
  } catch { syncStat.textContent = "(日曆同步失敗，請檢查 GAS 權限)"; }
});
