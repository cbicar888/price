let D = null, EV = [], gStart = null, lastSD = "", quote = "", hasWarn = false, soldOut = false, isAdmin = false, adminPwd = "", multiSel = new Set();
const BUF = 2 * 36e5, DEF_GAS = "https://google.com";
const ADDONS = [
  { id: "seat", name: "安全座椅", rate: 150, maxDays: 999 },
  { id: "booster", name: "增高座椅", rate: 100, maxDays: 999 },
  { id: "pet", name: "寵物保潔墊", rate: 100, maxDays: 999 },
  { id: "dashcam", name: "行車紀錄器", rate: 100, maxDays: 999 },
  { id: "safe", name: "安心服務", rate: 500, maxDays: 10, noLux: true }
];
const pad = n => String(n).padStart(2, "0");
const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (ds, n) => { let d = new Date(ds + "T12:00:00"); d.setDate(d.getDate() + n); return fmt(d); };
const fmtT = t => { let s = String(t || "0000").replace(":", "").padStart(4, "0"); return `${s.slice(0, 2)}:${s.slice(2, 4)}`; };
const codeOf = c => c[2].split("/")[1] || c[2];
const isLuxCar = c => Boolean(c && String(c[0]).startsWith("豪華"));
const dayType = ds => D.cny.includes(ds) ? "cny" : D.hol.includes(ds) ? "hol" : ((D.wknd_hol || []).includes(ds) || [0, 5, 6].includes(new Date(ds + "T12:00:00").getDay())) ? "wknd" : "wkdy";
const gasUrl = () => (D?.gas_url && D.gas_url.includes("/macros/")) ? D.gas_url : DEF_GAS;

// 內建中華民國116年（2027年）行政院正式公布假日備援表
const GOV_2027 = [
  { ds: "2027-01-01", desc: "中華民國開國紀念日" },
  { ds: "2027-02-05", desc: "農曆除夕" }, { ds: "2027-02-06", desc: "春節初一" }, { ds: "2027-02-07", desc: "春節初二" },
  { ds: "2027-02-08", desc: "春節初三" }, { ds: "2027-02-09", desc: "春節補假" }, { ds: "2027-02-10", desc: "春節補假" },
  { ds: "2027-02-27", desc: "周末" }, { ds: "2027-02-28", desc: "和平紀念日" }, { ds: "2027-03-01", desc: "和平紀念日補假" },
  { ds: "2027-04-03", desc: "周末" }, { ds: "2027-04-04", desc: "兒童節" }, { ds: "2027-04-05", desc: "民族掃墓節" }, { ds: "2027-04-06", desc: "兒童節補假" },
  { ds: "2027-05-01", desc: "勞動節" }, { ds: "2027-05-02", desc: "周末" },
  { ds: "2027-06-09", desc: "端午節" },
  { ds: "2027-09-15", desc: "中秋節" },
  { ds: "2027-09-28", desc: "教師節" },
  { ds: "2027-10-09", desc: "周末" }, { ds: "2027-10-10", desc: "國慶日" }, { ds: "2027-10-11", desc: "國慶日補假" },
  { ds: "2027-10-25", desc: "臺灣光復暨金門古寧頭大捷紀念日" },
  { ds: "2027-12-25", desc: "行憲紀念日" }
];

function cnyDisc(days) {
  let now = fmt(new Date()), p = (D.cny_rules?.periods || []).find(x => now >= x.start && now <= x.end);
  let t = p && [...p.tiers].sort((a, b) => b.min_days - a.min_days).find(x => days >= x.min_days);
  let pct = t ? Math.round(t.rate * 100) : 100;
  return t ? { rate: t.rate, label: `${p.label} ${pct % 10 === 0 ? pct / 10 : pct}折` } : { rate: 1, label: "" };
}

function chkHr(ds, ts, lbl) {
  let r = D.cny_rules || {};
  if ((r.closed_dates || []).includes(ds)) return `${lbl} (${ds}) 為門市公休日，全天不營業`;
  let end = (r.early_close_dates || []).includes(ds) ? (r.early_close_time || "17:00") : (dayType(ds) === "wkdy" ? D.hours.weekday[1] : D.hours.weekend_holiday[1]);
  return (ts < "09:00" || ts > end) ? `${lbl} (${ds} ${ts}) 超出當日營業時間 (09:00–${end})` : "";
}

function initAddonBar() {
  if (document.getElementById("addonBar") || typeof car === "undefined") return;
  let target = typeof stockMsg !== "undefined" ? stockMsg : car.parentElement?.parentElement;
  if (!target || !target.parentNode) return;
  let box = document.createElement("div");
  box.id = "addonBar";
  box.style.cssText = "margin:10px 0;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;font-size:13px;";
  box.innerHTML = `<span style="font-weight:700;color:#475569;">➕ 加購項目：</span>` + ADDONS.map(a =>
    `<label id="lbl_addon_${a.id}" style="display:inline-flex;align-items:center;gap:4px;margin:0;cursor:pointer;font-weight:500;color:#1e293b;">
      <input type="checkbox" id="addon_${a.id}" onchange="calc()" style="width:15px;height:15px;cursor:pointer;">
      <span>${a.name} ($${a.rate}/天${a.maxDays < 999 ? `，上限${a.maxDays}天` : ""})</span>
    </label>`
  ).join("");
  target.parentNode.insertBefore(box, target);
}

// 依據上方主選車型與下方多車勾選狀態，智慧決定「安心服務」是否反灰鎖定
function syncSafeAddonState() {
  if (!D) return;
  let selectedIdx = [...new Set([Number(car.value), ...multiSel])];
  let hasNormalCar = selectedIdx.some(idx => !isLuxCar(D.cars[idx]));
  ADDONS.forEach(a => {
    if (!a.noLux) return;
    let chk = document.getElementById(`addon_${a.id}`);
    let lbl = document.getElementById(`lbl_addon_${a.id}`);
    if (!chk) return;
    if (!hasNormalCar) {
      chk.disabled = true;
      if (lbl) { lbl.style.opacity = "0.45"; lbl.title = "目前所選皆為豪華車系，不附安心服務"; }
    } else {
      chk.disabled = false;
      if (lbl) { lbl.style.opacity = "1"; lbl.title = ""; }
    }
  });
}

function getSelectedAddons(days, isSingleLux) {
  syncSafeAddonState();
  let items = [];
  ADDONS.forEach(a => {
    let chk = document.getElementById(`addon_${a.id}`);
    if (!chk || chk.disabled || !chk.checked) return;
    if (a.noLux && isSingleLux) return;
    let billDays = Math.min(days, a.maxDays);
    items.push({ name: a.name, cost: billDays * a.rate, noLux: Boolean(a.noLux) });
  });
  return items;
}

function toggleMultiCar(idx, checked) {
  if (checked) multiSel.add(idx);
  else multiSel.delete(idx);
  syncSafeAddonState();
  updateMultiBar();
}

function clearMultiSel() {
  multiSel.clear();
  document.querySelectorAll(".multi-chk").forEach(el => el.checked = false);
  syncSafeAddonState();
  updateMultiBar();
}
function updateMultiBar() {
  let bar = document.getElementById("multiBar");
  let refBtn = typeof copyBtn !== "undefined" ? copyBtn : document.querySelector("button[onclick*='copy']");
  if (!refBtn || !refBtn.parentNode) return;
  if (!bar) {
    bar = document.createElement("span");
    bar.id = "multiBar";
    bar.style.cssText = "display:none;align-items:center;gap:6px;margin-left:8px;";
    refBtn.parentNode.appendChild(bar);
  }
  let allIdx = [...new Set([Number(car.value), ...multiSel])];
  if (multiSel.size === 0) {
    bar.style.display = "none";
    bar.innerHTML = "";
    return;
  }
  bar.style.display = "inline-flex";
  bar.innerHTML = `
    <button id="btnMultiCp" onclick="cpMulti()" style="background:#0f766e;color:#fff;border:none;border-radius:8px;padding:10px 14px;font-weight:700;font-size:14px;cursor:pointer;white-space:nowrap;">📋 多車報價 (${allIdx.length}台)</button>
    <button onclick="clearMultiSel()" style="background:#f1f5f9;color:#475569;border:1px solid #cbd5e1;border-radius:8px;padding:10px 10px;font-weight:600;font-size:13px;cursor:pointer;white-space:nowrap;">清除</button>
  `;
}

function calcCarPrice(c, d0, days, hasCny, disc) {
  let sub = 0, [cat, name, spec, orig, wkdy, wknd, hol, d3, d7, m30] = c;
  if (!hasCny && days === 30 && m30) {
    sub = m30;
  } else {
    for (let i = 0; i < days; i++) {
      let ds = addDays(d0, i), t = dayType(ds);
      let r = t === "cny" ? hol : (days >= 7 ? d7 : days >= 3 ? d3 : (t === "hol" ? hol : t === "wknd" ? wknd : wkdy));
      sub += r;
    }
  }
  let totAmt = hasCny ? Math.round(sub * disc.rate) : sub;
  let dep = (days === 30 && m30) ? m30 : (name.includes("ALPHARD") ? 20000 : 0);
  return { name, tot: totAmt, dep, isLux: isLuxCar(c) };
}

function cpMulti() {
  if (!D) return;
  let d0 = sD.value, t0 = sT.value, d1 = eD.value, t1 = eT.value;
  let s = new Date(`${d0}T${t0}`), e = new Date(`${d1}T${t1}`);
  if (!(e > s)) return;
  let days = Math.ceil((e - s) / 864e5);
  let hasCny = false;
  for (let i = 0; i < days; i++) if (dayType(addDays(d0, i)) === "cny") hasCny = true;
  let disc = hasCny ? cnyDisc(days) : { rate: 1, label: "" };

  let allIdx = [...new Set([Number(car.value), ...multiSel])];
  let results = allIdx.map(idx => calcCarPrice(D.cars[idx], d0, days, hasCny, disc));
  let normalCount = results.filter(r => !r.isLux).length;
  let luxCount = results.filter(r => r.isLux).length;

  let baseAddons = getSelectedAddons(days, false);
  let addonLines = baseAddons.map(a => {
    if (a.noLux) {
      if (normalCount === 0) return "";
      let totalSafe = a.cost * normalCount;
      let note = luxCount > 0 ? `（僅一般車系適用，${normalCount}台計費，豪華車已排除）` : (normalCount > 1 ? `（${normalCount}台各$${a.cost.toLocaleString()}）` : "");
      return `${a.name}：$${totalSafe.toLocaleString()}${note}`;
    }
    return `${a.name}：$${a.cost.toLocaleString()}`;
  }).filter(Boolean);

  let lines = [
    "【多車租車報價單】",
    `取車：${d0} ${t0}`,
    `還車：${d1} ${t1}`,
    `天數：共 ${days} 天`,
    ...results.map(r => {
      let depStr = r.dep > 0 ? `（押金 $${r.dep.toLocaleString()}）` : "";
      return `・${r.name}：$${r.tot.toLocaleString()}${depStr}`;
    }),
    ...addonLines
  ];

  navigator.clipboard?.writeText(lines.join("\n")).then(() => {
    let btn = document.getElementById("btnMultiCp");
    if (btn) {
      btn.textContent = "✅ 已複製多車報價";
      setTimeout(() => { btn.textContent = `📋 多車報價 (${allIdx.length}台)`; }, 1500);
    }
  });
}

function calc() {
  if (!D) return;
  let c = D.cars[car.value], [cat, name, spec, orig, wkdy, wknd, hol, d3, d7, m30] = c;
  let isLux = isLuxCar(c);
  let insNote = isLux
    ? `限駛300km/日(超額$10/km)｜附自負額$5萬丙式車體險（不附安心服務；本國籍提供吉時保、外籍加購 KLOOK 保險）`
    : `限駛400km/日(超額$5/km)｜附自負額$3萬丙式車體險`;

  let d0 = sD.value, t0 = sT.value, d1 = eD.value, t1 = eT.value;
  if (d0 !== lastSD) { lastSD = d0; gStart = d0; }
  let s = new Date(`${d0}T${t0}`), e = new Date(`${d1}T${t1}`), hrs = (e - s) / 36e5;
  let w = [chkHr(d0, t0, "取車時間"), chkHr(d1, t1, "還車時間")].filter(Boolean);
  if (hrs <= 0) w.unshift("還車時間必須晚於取車時間");
  hasWarn = w.length > 0;
  warnBox.style.display = hasWarn ? "block" : "none";
  warnBox.innerHTML = w.map(x => `⚠️ ${x}`).join("<br>");

  if (hrs <= 0) {
    tot.textContent = "$0";
    desc.textContent = "請選擇正確的取還車時間";
    det.innerHTML = "";
    quote = "";
    return;
  }

  let days = Math.ceil(hrs / 24), sub = 0, cnt = { wkdy: 0, wknd: 0, hol: 0, cny: 0, d3: 0, d7: 0 };
  let hasCny = false;
  for (let i = 0; i < days; i++) if (dayType(addDays(d0, i)) === "cny") hasCny = true;
  let isM30 = !hasCny && days === 30 && m30;

  if (isM30) {
    sub = m30;
  } else {
    for (let i = 0; i < days; i++) {
      let ds = addDays(d0, i), t = dayType(ds);
      let r = t === "cny" ? hol : (days >= 7 ? d7 : days >= 3 ? d3 : (t === "hol" ? hol : t === "wknd" ? wknd : wkdy));
      sub += r;
      if (t !== "cny" && days >= 7) cnt.d7++;
      else if (t !== "cny" && days >= 3) cnt.d3++;
      else cnt[t]++;
    }
  }

  let disc = hasCny ? cnyDisc(days) : { rate: 1, label: "" };
  let finalTot = hasCny ? Math.round(sub * disc.rate) : sub;
  let dep = (days === 30 && m30) ? m30 : (name.includes("ALPHARD") ? 20000 : 0);

  let bd = isM30 ? [`月租專案30天($${m30.toLocaleString()})`] : [
    cnt.wkdy && `平日${cnt.wkdy}天($${(cnt.wkdy * wkdy).toLocaleString()})`,
    cnt.wknd && `假日${cnt.wknd}天($${(cnt.wknd * wknd).toLocaleString()})`,
    cnt.hol && `連假${cnt.hol}天($${(cnt.hol * hol).toLocaleString()})`,
    cnt.d3 && `3天起優惠${cnt.d3}天($${(cnt.d3 * d3).toLocaleString()})`,
    cnt.d7 && `7天起優惠${cnt.d7}天($${(cnt.d7 * d7).toLocaleString()})`,
    cnt.cny && `春節${cnt.cny}天($${(cnt.cny * hol).toLocaleString()})`
  ].filter(Boolean);
  if (hasCny && disc.rate < 1) bd.push(`套用${disc.label}（原$${sub.toLocaleString()}）`);

  let addonItems = getSelectedAddons(days, isLux);
  let addonScreenStr = addonItems.length ? ` ｜ 加購：` + addonItems.map(a => `${a.name}$${a.cost.toLocaleString()}`).join("、") : "";

  tot.textContent = `$${finalTot.toLocaleString()}`;
  desc.innerHTML = `<b>${name}</b> ｜ 共 <b>${days}</b> 天 <span style="color:#666;font-size:13px;">(總計 ${Math.round(hrs)} 小時)</span>`;
  det.innerHTML = `${bd.join(" + ")}${addonScreenStr}<div style="color:#64748b;font-size:12px;margin-top:4px;">${insNote}</div>`;

  let qLines = [
    "【租車報價單】",
    `車型：${name}`,
    `取車：${d0} ${t0}`,
    `還車：${d1} ${t1}`,
    `天數：共 ${days} 天`,
    `總金額：$${finalTot.toLocaleString()}`
  ];
  if (dep > 0) qLines.push(`押金：$${dep.toLocaleString()}`);
  addonItems.forEach(a => qLines.push(`${a.name}：$${a.cost.toLocaleString()}`));
  quote = qLines.join("\n");

  updateMultiBar();
  checkStock();
  renderGantt();
}

function copyQuote() {
  if (!quote) return;
  if (soldOut) { alert("⚠️ 該時段已無空車，無法複製單車報價！"); return; }
  if (hasWarn && !confirm("⚠️ 目前有營業時間警示，確定仍要複製報價嗎？")) return;
  navigator.clipboard?.writeText(quote).then(() => {
    copyBtn.textContent = "✅ 已複製";
    setTimeout(() => copyBtn.textContent = "📋 複製報價", 1500);
  });
}
const toMs = (ds, ts) => new Date(`${ds}T${fmtT(ts)}:00`).getTime();
const evSpan = ev => [toMs(ev.startYMD, ev.startTime), toMs(ev.endYMD, ev.endTime) + BUF];
function normPlate(p) {
  let s = String(p || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return (D.plate_alias && D.plate_alias[s]) || s;
}
function evMatches(ev, c) {
  let code = codeOf(c), ep = normPlate(ev.plate);
  return ep ? (D.plates[code] || []).includes(ep) : (ev.summary || "").toUpperCase().includes(code);
}

function checkStock() {
  if (!D) return;
  let c = D.cars[car.value], code = codeOf(c), all = D.plates[code] || [];
  let s = toMs(sD.value, sT.value), e = toMs(eD.value, eT.value);
  if (!(e > s)) { stockMsg.style.display = "none"; return; }
  let busy = new Set(), unknown = 0;
  EV.forEach(ev => {
    if (!evMatches(ev, c)) return;
    let [es, ee] = evSpan(ev);
    if (es < e && ee > s) { let ep = normPlate(ev.plate); ep ? busy.add(ep) : unknown++; }
  });
  let free = all.filter(p => !busy.has(p)), rem = Math.max(0, free.length - unknown);
  soldOut = rem === 0;
  if (typeof copyBtn !== "undefined") copyBtn.style.display = soldOut ? "none" : "inline-block";
  stockMsg.style.display = "block";
  stockMsg.className = "stock-msg " + (rem ? "stock-ok" : "stock-no");
  stockMsg.innerHTML = rem
    ? `✅ <b>尚有空車（剩 ${rem}/${all.length} 台）</b>：可排車牌 ${free.join("、") || "待指定"}`
    : `❌ <b>此時段已無空車（0/${all.length} 台）</b>：請調整日期時間或改選其他車型`;
}

function renderGantt() {
  if (!D) return;
  let s0 = gStart || sD.value, DAYS = 14, qS = toMs(sD.value, sT.value), qE = toMs(eD.value, eT.value);
  let dates = Array.from({ length: DAYS }, (_, i) => addDays(s0, i));
  let h = `<thead><tr><th class="sticky-col" style="min-width:130px;text-align:left;background:#1e3a5f">車型 / 車牌</th>` +
    dates.map(ds => {
      let d = new Date(ds + "T12:00:00"), w = "日一二三四五六"[d.getDay()];
      let cls = (dayType(ds) === "hol" || dayType(ds) === "cny") ? "g-hol" : dayType(ds) === "wknd" ? "g-wknd" : "";
      return `<th class="${cls}" style="min-width:64px">${ds.slice(5)}<br>(${w})</th>`;
    }).join("") + `</tr></thead><tbody>`;
  let rows = "";
  D.cars.forEach(c => {
    let code = codeOf(c), ps = D.plates[code] || [];
    ps.forEach((p, idx) => {
      rows += `<tr><td class="sticky-col" style="text-align:left;background:#fff;white-space:nowrap">${idx === 0 ? `<b>${c[1]}</b><br>` : ""}<span style="color:#475569;font-size:12px">${p}</span></td>` +
        dates.map(ds => {
          let cS = toMs(ds, "0000"), cE = toMs(ds, "2359");
          let hit = EV.find(ev => normPlate(ev.plate) === p && evSpan(ev)[0] < cE && evSpan(ev)[1] > cS);
          let inQ = qE > qS && qS < cE && qE > cS;
          let cls = hit ? "g-busy" : "g-free";
          if (inQ) cls += hit ? " g-conflict" : " g-sel";
          let tip = hit ? `${hit.customer || "已預約"} (${hit.startYMD} ${fmtT(hit.startTime)} ~ ${hit.endYMD} ${fmtT(hit.endTime)} +2h整備)` : "空車可預約";
          return `<td class="${cls}" title="${tip}">${hit ? (hit.customer || "已訂") : "空車"}</td>`;
        }).join("") + `</tr>`;
    });
  });
  ganttTbl.innerHTML = h + rows + `</tbody>`;
  if (typeof gRange !== "undefined") gRange.textContent = `${dates[0]} ~ ${dates[DAYS - 1]}`;
}
function shiftGantt(n) { gStart = addDays(gStart || sD.value, n); renderGantt(); }
function resetGantt() { gStart = sD.value; renderGantt(); }

function renderTbl() {
  let thead = `<tr><th style="width:44px;text-align:center;">報價</th><th>級距</th><th>車型</th><th>排氣量/代碼</th><th>原價</th><th>平日</th><th>假日</th><th>連假</th><th>3天起</th><th>7天起</th><th>月租</th></tr>`;
  let tbody = D.cars.map((c, idx) => {
    let chkCell = `<td style="text-align:center;"><input type="checkbox" class="multi-chk" data-idx="${idx}" ${multiSel.has(idx) ? "checked" : ""} onchange="toggleMultiCar(${idx}, this.checked)" style="width:16px;height:16px;cursor:pointer;"></td>`;
    let cells = c.map((v, i) => {
      if (typeof v !== "number") return `<td>${v}</td>`;
      if (!isAdmin) return `<td>$${v.toLocaleString()}</td>`;
      return `<td><input type="number" step="50" value="${v}" style="width:68px;padding:3px 4px;font-size:13px;text-align:right" onchange="D.cars[${idx}][${i}]=Number(this.value);calc()"></td>`;
    }).join("");
    return `<tr style="cursor:pointer" onclick="if(event.target.tagName!=='INPUT'){car.value=${idx};calc();window.scrollTo({top:0,behavior:'smooth'})}">${chkCell}${cells}</tr>`;
  }).join("");
  let tableEl = tb.closest("table");
  if (tableEl && tableEl.tHead) tableEl.tHead.innerHTML = thead;
  tb.innerHTML = tbody;
  updateMultiBar();
}
function toggleAdmin() {
  if (!isAdmin) {
    let p = prompt("請輸入管理密碼：");
    if (p === null) return;
    if (!p.trim()) { alert("⚠️ 密碼不可為空！"); return; }
    adminPwd = p.trim();
  }
  isAdmin = !isAdmin;
  adminBox.style.display = isAdmin ? "block" : "none";
  adminBtn.textContent = isAdmin ? "❌ 關閉管理模式" : "⚙️ 管理價格 / 連假";
  adminBtn.style.background = isAdmin ? "#475569" : "#d97706";
  if (isAdmin) renderAdminDates();
  renderTbl();
}

function renderAdminDates() {
  if (!D) return;
  D.wknd_hol = D.wknd_hol || [];
  D.cny_rules = D.cny_rules || { closed_dates: [], early_close_dates: [], early_close_time: "17:00", periods: [] };
  D.cny_rules.closed_dates = D.cny_rules.closed_dates || [];
  D.cny_rules.early_close_dates = D.cny_rules.early_close_dates || [];

  const tags = (arr, key, bg) => arr.sort().map(ds =>
    `<span style="display:inline-flex;align-items:center;gap:4px;background:${bg};padding:3px 8px;border-radius:6px;font-size:12px;margin:2px;">${ds}<b style="cursor:pointer;color:#b91c1c" onclick="delDate('${key}','${ds}')">×</b></span>`
  ).join("") || `<span style="color:#94a3b8;font-size:12px">尚無設定</span>`;

  holTags.innerHTML = tags(D.hol, "hol", "#fee2e2");
  wkndHolTags.innerHTML = tags(D.wknd_hol, "wknd_hol", "#fef3c7");
  cnyTags.innerHTML = tags(D.cny, "cny", "#ffedd5");
  closedTags.innerHTML = tags(D.cny_rules.closed_dates, "closed", "#e2e8f0");
  earlyTags.innerHTML = tags(D.cny_rules.early_close_dates, "early", "#e0f2fe");
  earlyTime.value = D.cny_rules.early_close_time || "17:00";

  cnyTiers.innerHTML = (D.cny_rules.periods || []).map((p, pi) => `
    <div style="background:#fff;border:1px solid #fed7aa;border-radius:8px;padding:8px;margin-bottom:6px;font-size:12px;">
      <b>${p.label}</b>（${p.start} ~ ${p.end}）：
      ${p.tiers.map((t, ti) => `滿${t.min_days}天 <input type="number" step="0.05" min="0.1" max="1" value="${t.rate}" style="width:54px;padding:2px 4px;font-size:12px" onchange="D.cny_rules.periods[${pi}].tiers[${ti}].rate=Number(this.value);calc()"> 折`).join(" ｜ ")}
    </div>`).join("");
}

function addDate(key) {
  let inp = document.getElementById(key + "Inp"), v = inp.value;
  if (!v) return;
  let arr = key === "closed" ? D.cny_rules.closed_dates : key === "early" ? D.cny_rules.early_close_dates : D[key];
  if (!arr.includes(v)) arr.push(v);
  inp.value = "";
  renderAdminDates(); calc(); renderGantt();
}
function delDate(key, ds) {
  if (key === "closed") D.cny_rules.closed_dates = D.cny_rules.closed_dates.filter(x => x !== ds);
  else if (key === "early") D.cny_rules.early_close_dates = D.cny_rules.early_close_dates.filter(x => x !== ds);
  else D[key] = D[key].filter(x => x !== ds);
  renderAdminDates(); calc(); renderGantt();
}

async function importGovCal() {
  let yr = Number(govYear.value) || (new Date().getFullYear() + 1);
  let btn = btnGovImport;
  btn.disabled = true; btn.textContent = "⏳ 正在抓取行政院行事曆...";
  try {
    let raw = [];
    try {
      let r = await fetch(`https://jsdelivr.net{yr}.json`);
      if (r.ok) {
        let arr = await r.json();
        raw = arr.filter(x => x.isHoliday).map(x => ({
          ds: `${x.date.slice(0, 4)}-${x.date.slice(4, 6)}-${x.date.slice(6, 8)}`,
          desc: x.description || ""
        }));
      }
    } catch (e) {}
    if (!raw.length && yr === 2027) raw = GOV_2027;
    if (!raw.length) throw new Error(`尚無 ${yr} 年行事曆資料，請確認年份或手動新增日期`);

    let holSet = new Set(raw.map(x => x.ds));
    let newCny = [], newHol = [], newSingleHol = [];

    let visited = new Set();
    raw.forEach(item => {
      if (visited.has(item.ds)) return;
      let grp = [item];
      visited.add(item.ds);
      let prev = addDays(item.ds, -1);
      while (holSet.has(prev) && !visited.has(prev)) {
        grp.unshift(raw.find(x => x.ds === prev));
        visited.add(prev);
        prev = addDays(prev, -1);
      }
      let next = addDays(item.ds, 1);
      while (holSet.has(next) && !visited.has(next)) {
        grp.push(raw.find(x => x.ds === next));
        visited.add(next);
        next = addDays(next, 1);
      }

      let isCnyGrp = grp.some(x => /除夕|春節|初一|初二|初三|初四|初五/.test(x.desc));
      let hasNamed = grp.some(x => x.desc && x.desc !== "周末" && !x.desc.includes("例假"));

      if (isCnyGrp) {
        let first = grp[0].ds;
        [addDays(first, -2), addDays(first, -1), ...grp.map(x => x.ds)].forEach(d => newCny.push(d));
      } else if (hasNamed && grp.length >= 3) {
        let first = grp[0].ds;
        [addDays(first, -1), ...grp.map(x => x.ds)].forEach(d => newHol.push(d));
      } else if (hasNamed && grp.length === 1) {
        let d = grp[0].ds, dow = new Date(d + "T12:00:00").getDay();
        if (dow === 2) {
          [addDays(d, -4), addDays(d, -3), addDays(d, -2), addDays(d, -1), d].forEach(x => newHol.push(x));
        } else if (dow === 4) {
          [addDays(d, -1), d, addDays(d, 1), addDays(d, 2), addDays(d, 3)].forEach(x => newHol.push(x));
        } else if (dow === 3) {
          [addDays(d, -1), d].forEach(x => newSingleHol.push(x));
        }
      }
    });

    newCny = [...new Set(newCny)].sort();
    newHol = [...new Set(newHol)].filter(d => !newCny.includes(d)).sort();
    newSingleHol = [...new Set(newSingleHol)].filter(d => !newCny.includes(d) && !newHol.includes(d)).sort();

    let msg = `✅ 成功解析 ${yr} 年政府行事曆！\n\n` +
      `🧨 春節期間（含除夕前2天）：共 ${newCny.length} 天\n   (${newCny[0] || ""} ~ ${newCny[newCny.length - 1] || ""})\n` +
      `🏮 連假期間（含前1天T-1及請一休四）：共 ${newHol.length} 天\n   (${newHol.join(", ") || "無"})\n` +
      `📅 孤島單日國定假日（當日＋前1天算假日價）：共 ${newSingleHol.length} 天\n   (${newSingleHol.join(", ") || "無"})\n\n` +
      `按「確定」將以上日期合併匯入（不會更動任何公休或提早打烊時間），匯入後請記得按「💾 儲存並發布更新」！`;

    if (confirm(msg)) {
      D.cny = [...new Set([...D.cny, ...newCny])].sort();
      D.hol = [...new Set([...D.hol, ...newHol])].sort();
      D.wknd_hol = [...new Set([...(D.wknd_hol || []), ...newSingleHol])].sort();
      renderAdminDates(); calc(); renderGantt();
      alert("✅ 已匯入至畫面！請確認無誤後點擊「💾 儲存並發布更新」寫入雲端。");
    }
  } catch (err) {
    alert("❌ 匯入失敗：" + err.message);
  } finally {
    btn.disabled = false; btn.textContent = "🔄 自動匯入政府行事曆 (T-1/T-2)";
  }
}

async function saveConfig() {
  let p = prompt("請再次輸入管理密碼以確認儲存並發布更新：", adminPwd || "");
  if (p === null) return;
  if (!p.trim()) { alert("⚠️ 密碼不可為空！"); return; }
  adminPwd = p.trim();
  btnSave.disabled = true; btnSave.textContent = "⏳ 儲存中...";
  try {
    let res = await fetch(gasUrl(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "saveConfig", password: adminPwd, config: D })
    });
    let j = await res.json();
    if (j.error) throw new Error(j.error);
    alert("✅ 儲存成功！所有裝置重新整理後將立即套用最新價格與連假設定。");
  } catch (e) {
    alert("❌ 儲存失敗：" + e.message);
  } finally {
    btnSave.disabled = false; btnSave.textContent = "💾 儲存並發布更新";
  }
}

async function init() {
  D = await (await fetch("price.json?v=" + Date.now())).json();
  try {
    let cr = await (await fetch(`${gasUrl()}?action=getConfig&t=${Date.now()}`)).json();
    if (cr && cr.config && cr.config.cars) {
      D = cr.config;
      if (typeof srcBadge !== "undefined") {
        srcBadge.textContent = "● 雲端最新價格";
        srcBadge.style.color = "#15803d";
      }
    }
  } catch (e) {}

  let n = new Date(), tmr = new Date(n.getTime() + 864e5);
  sD.value = fmt(n); eD.value = fmt(tmr);
  sT.value = eT.value = "10:00";
  gStart = sD.value;
  car.innerHTML = D.cars.map((c, i) => `<option value="${i}">${c[1]} (${c[2]})</option>`).join("");
  initAddonBar();
  renderTbl();
  calc();

  try {
    let r = await (await fetch(`${gasUrl()}?t=${Date.now()}`)).json();
    EV = r.events || [];
    if (typeof calStat !== "undefined") {
      calStat.textContent = `● 已同步 (${EV.length}筆預約)`;
      calStat.style.color = "#15803d";
    }
    checkStock(); renderGantt();
  } catch (e) {
    if (typeof calStat !== "undefined") {
      calStat.textContent = "● 離線模式";
      calStat.style.color = "#b45309";
    }
    renderGantt();
  }
}
init();
