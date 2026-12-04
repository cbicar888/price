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

const GOV_2027 = [
  { ds: "2027-01-01", desc: "中華民國開國紀念日" },
  { ds: "2027-02-05", desc: "農曆除夕" }, { ds: "2027-02-06", desc: "春節初一" }, { ds: "2027-02-07", desc: "春節初二" },
  { ds: "2027-02-08", desc: "春節初三" }, { ds: "2027-02-09", desc: "春節補假" }, { ds: "2027-02-10", desc: "春節補假" },
  { ds: "2027-02-27", desc: "周末" }, { ds: "2027-02-28", desc: "和平紀念日" }, { ds: "2027-03-01", desc: "和平紀念日補假" },
  { ds: "2027-04-03", desc: "周末" }, { ds: "2027-04-04", desc: "兒童節" }, { ds: "2027-04-05", desc: "民族掃墓節" }, { ds: "2027-04-06", desc: "兒童節補假" },
  { ds: "2027-05-01", desc: "勞動節" }, { ds: "2027-05-02", desc: "周末" },
  { ds: "2027-06-09", desc: "端午節" }, { ds: "2027-09-15", desc: "中秋節" }, { ds: "2027-09-28", desc: "教師節" },
  { ds: "2027-10-09", desc: "周末" }, { ds: "2027-10-10", desc: "國慶日" }, { ds: "2027-10-11", desc: "國慶日補假" },
  { ds: "2027-10-25", desc: "臺灣光復暨金門古寧頭大捷紀念日" }, { ds: "2027-12-25", desc: "行憲紀念日" }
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
  if (document.getElementById("addonBar") || typeof stockMsg === "undefined") return;
  let box = document.createElement("div");
  box.id = "addonBar";
  box.style.cssText = "margin:10px 0;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;font-size:13px;";
  box.innerHTML = `<span style="font-weight:700;color:#475569;">➕ 加購項目：</span>` + ADDONS.map(a =>
    `<label id="lbl_addon_${a.id}" style="display:inline-flex;align-items:center;gap:4px;margin:0;cursor:pointer;font-weight:500;color:#1e293b;">
      <input type="checkbox" id="addon_${a.id}" onchange="calc()" style="width:15px;height:15px;cursor:pointer;">
      <span>${a.name} ($${a.rate}/天${a.maxDays < 999 ? `，上限${a.maxDays}天` : ""})</span>
    </label>`
  ).join("");
  stockMsg.parentNode.insertBefore(box, stockMsg);
}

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
      if (lbl) lbl.style.opacity = "0.45";
    } else {
      chk.disabled = false;
      if (lbl) lbl.style.opacity = "1";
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
    items.push({ name: a.name, cost: Math.min(days, a.maxDays) * a.rate, noLux: Boolean(a.noLux) });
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
  let bar = document.getElementById("multiQuoteBar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "multiQuoteBar";
    bar.style.cssText = "margin-top:10px;display:none;align-items:center;gap:8px;flex-wrap:wrap;";
    copyBtn.parentNode.insertBefore(bar, copyBtn.nextSibling);
  }
  if (!multiSel.size) {
    bar.style.display = "none";
    return;
  }
  bar.style.display = "flex";
  bar.innerHTML = `
    <button type="button" onclick="cpMulti()" style="background:#0f766e;color:#fff;border:none;padding:8px 14px;border-radius:6px;font-weight:600;cursor:pointer;">📋 複製勾選多車報價 (已選 ${multiSel.size} 台)</button>
    <button type="button" onclick="clearMultiSel()" style="background:#e2e8f0;color:#334155;border:none;padding:8px 10px;border-radius:6px;cursor:pointer;font-size:13px;">清除勾選</button>
  `;
}

function calcCarTotal(c, days, cnt, hasCny, disc) {
  if (!hasCny && days === 30 && c[9]) return c[9];
  let normDays = cnt.wkdy + cnt.wknd;
  let longU = !hasCny ? (days >= 7 ? c[8] : days >= 3 ? c[7] : 0) : 0;
  let cnyU = Math.round(c[6] * disc.rate);
  return (longU ? normDays * longU : cnt.wkdy * c[3] + cnt.wknd * c[4]) + cnt.hol * c[5] + cnt.cny * cnyU;
}

function cpMulti() {
  if (!D || !multiSel.size) return;
  let s = new Date(`${sD.value}T${sT.value}`), e = new Date(`${eD.value}T${eT.value}`), hrs = Math.ceil((e - s) / 36e5);
  if (isNaN(hrs) || hrs <= 0) return alert("請先確認取還車時間！");
  if (hasWarn && !confirm("目前試算時間或天數有違反門市規則的警告，確定仍要複製多車報價嗎？")) return;

  let days = Math.ceil(hrs / 24), cnt = { wkdy: 0, wknd: 0, hol: 0, cny: 0 }, cur = new Date(s);
  for (let i = 0; i < days; i++, cur.setDate(cur.getDate() + 1)) cnt[dayType(fmt(cur))]++;
  let hasCny = cnt.cny > 0, inCny = hasCny || dayType(fmt(e)) === "cny", disc = cnyDisc(days);

  let allIdx = [...new Set([Number(car.value), ...multiSel])].sort((a, b) => a - b);
  let normalCount = allIdx.filter(idx => !isLuxCar(D.cars[idx])).length;
  let luxCount = allIdx.filter(idx => isLuxCar(D.cars[idx])).length;

  let lines = allIdx.map(idx => {
    let c = D.cars[idx];
    let sum = calcCarTotal(c, days, cnt, hasCny, disc);
    let dep = (days === 30 && c[9]) ? c[9] : (c[1].includes("ALPHARD") ? 20000 : 0);
    return `• ${c[1]}：$${sum.toLocaleString()}${dep ? `（押金 $${dep.toLocaleString()}）` : ""}`;
  });

  let addonLines = getSelectedAddons(days, false).map(a => {
    if (a.noLux) {
      if (normalCount === 0) return "";
      let totalSafe = a.cost * normalCount;
      let note = luxCount > 0 ? `（僅一般車系適用，${normalCount}台計費，豪華車已排除）` : (normalCount > 1 ? `（${normalCount}台各$${a.cost.toLocaleString()}）` : "");
      return `${a.name}：$${totalSafe.toLocaleString()}${note}`;
    }
    return `${a.name}：$${a.cost.toLocaleString()}`;
  }).filter(Boolean);

  let multiQuote = [
    "【租車報價單】",
    `取車：${sD.value} ${sT.value}`,
    `還車：${eD.value} ${eT.value}`,
    `天數：共 ${days} 天`,
    "",
    ...lines,
    ...addonLines,
    inCny && D.cny_rules?.notice_text ? `\n${D.cny_rules.notice_text}` : ""
  ].filter(v => v !== false && v !== "").join("\n").replace(/\n{3,}/g, "\n\n");

  navigator.clipboard.writeText(multiQuote).then(() => {
    let btn = document.querySelector("#multiQuoteBar button");
    if (btn) {
      let o = btn.textContent;
      btn.textContent = "✅ 已複製多車報價！";
      setTimeout(() => btn.textContent = o, 1400);
    }
  });
}

function renderPriceTable() {
  const cols = "6,3,4,5,7,8,9".split(",");
  let theadRow = tb.parentElement.querySelector("thead tr");
  if (theadRow) {
    let firstTh = theadRow.querySelector("th.multi-th");
    if (!isAdmin && !firstTh) {
      let th = document.createElement("th");
      th.className = "multi-th";
      th.textContent = "報價";
      th.style.width = "42px";
      theadRow.insertBefore(th, theadRow.firstChild);
    } else if (isAdmin && firstTh) {
      firstTh.remove();
    }
  }

  tb.innerHTML = D.cars.map((c, i) => isAdmin
    ? `<tr><td>${c[0]}</td><td>${c[1]}</td><td>${c[2]}</td>${cols.map(k => `<td><input type="number" class="num-in" data-r="${i}" data-c="${k}" value="${c[k]}"></td>`).join("")}</tr>`
    : `<tr onclick="car.value=${i};calc();scrollTo({top:0,behavior:'smooth'})"><td onclick="event.stopPropagation()" style="text-align:center;"><input type="checkbox" class="multi-chk" ${multiSel.has(i) ? "checked" : ""} onchange="toggleMultiCar(${i}, this.checked)" style="width:16px;height:16px;cursor:pointer;"></td><td>${c[0]}</td><td>${c[1]}</td><td>${c[2]}</td>${cols.map(k => `<td>$${c[k].toLocaleString()}</td>`).join("")}</tr>`
  ).join("");
  updateMultiBar();
}
function calc() {
  if (!D) return;
  if (sD.value !== lastSD) { lastSD = sD.value; if (sD.value) gStart = sD.value; }
  let c = D.cars[car.value], s = new Date(`${sD.value}T${sT.value}`), e = new Date(`${eD.value}T${eT.value}`), hrs = Math.ceil((e - s) / 36e5);
  let isLux = isLuxCar(c);
  if (isNaN(hrs) || hrs <= 0) {
    tot.textContent = "$0"; desc.textContent = "請選擇正確的取還車時間"; det.innerHTML = "";
    warnBox.style.display = "none"; stockMsg.style.display = "none"; copyBtn.style.display = "inline-block";
    quote = ""; hasWarn = false; soldOut = false; renderGantt(); return;
  }

  let days = Math.ceil(hrs / 24), cnt = { wkdy: 0, wknd: 0, hol: 0, cny: 0 }, cur = new Date(s);
  for (let i = 0; i < days; i++, cur.setDate(cur.getDate() + 1)) cnt[dayType(fmt(cur))]++;
  let hasCny = cnt.cny > 0, inCny = hasCny || dayType(fmt(e)) === "cny", disc = cnyDisc(days), r = D.cny_rules || {};

  let w = [chkHr(sD.value, sT.value, "取車時間"), chkHr(eD.value, eT.value, "還車時間")];
  if (inCny && r.min_days && days < r.min_days) w.push(`春節期間（含除夕前 2 天）租期最少需滿 ${r.min_days} 天（目前僅 ${days} 天）`);
  if (inCny && r.no_return_dates?.includes(eD.value)) w.push(`春節期間（${eD.value}）不受理還車，請調整還車日期`);
  w = w.filter(Boolean);
  hasWarn = w.length > 0;
  warnBox.style.display = hasWarn ? "block" : "none";
  warnBox.innerHTML = w.map(x => `⚠️ ${x}`).join("<br>");

  let sum = calcCarTotal(c, days, cnt, hasCny, disc);
  let isM30 = !hasCny && days === 30 && c[9];
  let normDays = cnt.wkdy + cnt.wknd;
  let longU = !hasCny ? (days >= 7 ? c[8] : days >= 3 ? c[7] : 0) : 0;
  let cnyU = Math.round(c[6] * disc.rate);
  let dep = isM30 ? c[9] : (c[1].includes("ALPHARD") ? 20000 : 0);

  let bd = isM30 ? [`月租專案 30 天 $${c[9].toLocaleString()}`] : [
    longU && normDays ? `一般平假日 ${normDays} 天 × $${longU.toLocaleString()} (${days >= 7 ? "7天起優惠" : "3天起優惠"})` : "",
    !longU && cnt.wkdy ? `平日 ${cnt.wkdy} 天 × $${c[3].toLocaleString()}` : "",
    !longU && cnt.wknd ? `假日 ${cnt.wknd} 天 × $${c[4].toLocaleString()}` : "",
    cnt.hol ? `連假 ${cnt.hol} 天 × $${c[5].toLocaleString()}` : "",
    cnt.cny ? `春節 ${cnt.cny} 天 × $${cnyU.toLocaleString()} (${disc.label || "原價"})` : ""
  ].filter(Boolean);

  let addonItems = getSelectedAddons(days, isLux);
  let addonScreenStr = addonItems.length ? ` ｜ 加購：` + addonItems.map(a => `${a.name}$${a.cost.toLocaleString()}`).join("、") : "";
  let insNote = isLux
    ? `限駛${c[10] || 300}km/日(超額$${c[11] || 10}/km)｜附自負額$5萬丙式車體險（不附安心服務；本國籍提供吉時保、外籍加購 KLOOK 保險）`
    : `限駛${c[10] || 400}km/日(超額$${c[11] || 5}/km)｜附自負額$3萬丙式車體險`;

  tot.textContent = `$${sum.toLocaleString()}`;
  desc.innerHTML = `<b>${c[1]}</b> ｜ 共 <b>${days}</b> 天 <span style="color:#666;font-size:13px;">(總計 ${hrs} 小時)</span>`;
  det.innerHTML = `${bd.join(" + ")}${addonScreenStr}<div style="color:#64748b;font-size:12px;margin-top:4px;">${insNote}</div>`;

  let qLines = [
    "【租車報價單】",
    `車型：${c[1]}`,
    `取車：${sD.value} ${sT.value}`,
    `還車：${eD.value} ${eT.value}`,
    `天數：共 ${days} 天`,
    `總金額：$${sum.toLocaleString()}`
  ];
  if (dep > 0) qLines.push(`押金：$${dep.toLocaleString()}`);
  addonItems.forEach(a => qLines.push(`${a.name}：$${a.cost.toLocaleString()}`));
  if (inCny && r.notice_text) qLines.push(`\n${r.notice_text}`);
  quote = qLines.join("\n");

  updateMultiBar();
  checkStock();
  renderGantt();
}

function copyQuote() {
  if (!quote) return;
  if (soldOut) return alert("此時段該車型已無空車，無法複製報價單！");
  if (hasWarn && !confirm("目前試算時間或天數有違反門市規則的警告，確定仍要複製報價單嗎？")) return;
  navigator.clipboard.writeText(quote).then(() => {
    let o = copyBtn.textContent; copyBtn.textContent = "✅ 已複製！";
    setTimeout(() => copyBtn.textContent = o, 1400);
  });
}

const toMs = (ds, ts) => new Date(`${ds}T${fmtT(ts)}:00`).getTime();
const evSpan = ev => [toMs(ev.startYMD, ev.startTime), toMs(ev.endYMD, ev.endTime) + BUF];
function normPlate(p) { let s = String(p || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase(); return (D.plate_alias && D.plate_alias[s]) || s; }
function evMatches(ev, c) { let code = codeOf(c), ep = normPlate(ev.plate); return ep ? (D.plates[code] || []).includes(ep) : (ev.summary || "").toUpperCase().includes(code); }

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
  copyBtn.style.display = soldOut ? "none" : "inline-block";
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
  let h = `<thead><tr><th class="g-car">車型</th><th class="g-plate">車牌</th>` +
    dates.map(ds => {
      let d = new Date(ds + "T12:00:00"), w = "日一二三四五六"[d.getDay()];
      let t = dayType(ds), cls = t === "cny" ? "g-cny" : t === "hol" ? "g-hol" : t === "wknd" ? "g-wknd" : "";
      let tag = t === "cny" ? "春節" : t === "hol" ? "連假" : ((D.wknd_hol || []).includes(ds) ? "(假)" : "");
      return `<th class="${cls}">${ds.slice(5)}<br>(${w})${tag ? `<br><span style="font-size:10px">${tag}</span>` : ""}</th>`;
    }).join("") + `</tr></thead><tbody>`;
  let rows = "";
  D.cars.forEach(c => {
    let code = codeOf(c), ps = D.plates[code] || [];
    ps.forEach((p, idx) => {
      rows += `<tr>` + (idx === 0 ? `<td class="g-car" rowspan="${ps.length}">${c[1]}</td>` : "") +
        `<td class="g-plate">${p}</td>` +
        dates.map(ds => {
          let cS = toMs(ds, "0000"), cE = toMs(ds, "2359");
          let hit = EV.find(ev => normPlate(ev.plate) === p && evSpan(ev)[0] < cE && evSpan(ev)[1] > cS);
          let inQ = qE > qS && qS < cE && qE > cS;
          let cls = hit ? "g-busy" : "g-free";
          if (inQ) cls += hit ? " g-conflict" : " g-sel";
          let endH = hit ? new Date(evSpan(hit)[1]) : null;
          let bufStr = endH ? `${pad(endH.getHours())}:${pad(endH.getMinutes())}` : "";
          let tip = hit ? `${hit.customer || "已預約"} (${hit.startYMD} ${fmtT(hit.startTime)} ~ ${hit.endYMD} ${fmtT(hit.endTime)}，${bufStr}整備完)` : "空車可預約";
          return `<td class="${cls}" title="${tip}">${hit ? `已訂<br><span style="font-size:10px">(${bufStr})</span>` : "空"}</td>`;
        }).join("") + `</tr>`;
    });
  });
  ganttTbl.innerHTML = h + rows + `</tbody>`;
}
function shiftGantt(n) { gStart = addDays(gStart || sD.value, n); renderGantt(); }
function resetGantt() { gStart = sD.value; renderGantt(); }
function toggleAdmin() {
  if (!isAdmin) {
    let pwd = prompt("請輸入管理員密碼以開啟編輯模式：");
    if (pwd === null) return;
    if (!pwd.trim()) return alert("密碼不可為空！");
    adminPwd = pwd.trim();
  }
  isAdmin = !isAdmin;
  adminBox.style.display = isAdmin ? "block" : "none";
  adminBtn.textContent = isAdmin ? "✅ 退出管理" : "⚙️ 管理價格 / 連假";
  adminBtn.style.background = isAdmin ? "#475569" : "#d97706";
  if (isAdmin) {
    gasIn.value = gasUrl();
    renderAdminDates();
  }
  renderPriceTable();
}

function renderAdminDates() {
  const renderTags = (boxId, arr, type) => {
    let el = document.getElementById(boxId);
    if (!el) return;
    el.innerHTML = arr.map(ds =>
      `<span class="d-tag ${type === "cny" ? "cny" : type === "wknd_hol" ? "wknd" : ""}">${ds}<button type="button" onclick="delDate('${type}','${ds}')">×</button></span>`
    ).join("");
  };
  renderTags("holTags", D.hol, "hol");
  renderTags("wkndHolTags", D.wknd_hol || [], "wknd_hol");
  renderTags("cnyTags", D.cny, "cny");
}

function addDate(type) {
  let inp = type === "hol" ? addHolIn : addCnyIn;
  let ds = inp.value;
  if (!ds) return;
  if (!D[type].includes(ds)) {
    D[type].push(ds);
    D[type].sort();
  }
  inp.value = "";
  renderAdminDates();
  calc();
}

function delDate(type, ds) {
  D[type] = (D[type] || []).filter(x => x !== ds);
  renderAdminDates();
  calc();
}

async function importGovCal() {
  let y = Number(govYearIn.value);
  if (!y || y < 2025 || y > 2035) return alert("請輸入正確年份（2025~2035）");
  let btn = importGovBtn, oldTxt = btn.textContent;
  btn.disabled = true; btn.textContent = "⏳ 正在解析政府行事曆...";
  try {
    let list = null;
    try {
      let res = await fetch(`https://jsdelivr.net{y}.json`);
      if (res.ok) {
        let raw = await res.json();
        list = raw.filter(x => x.isHoliday).map(x => ({
          ds: `${x.date.slice(0, 4)}-${x.date.slice(4, 6)}-${x.date.slice(6, 8)}`,
          desc: x.description || ""
        }));
      }
    } catch (e) {}

    if (!list && y === 2027) list = GOV_2027;
    if (!list || !list.length) throw new Error(`無法取得 ${y} 年政府行事曆（可能尚未公布）`);

    let holSet = new Set(list.map(x => x.ds));
    let descMap = {};
    list.forEach(x => { descMap[x.ds] = x.desc; });

    let sorted = [...holSet].sort();
    let visited = new Set(), cnyDates = new Set(), holDates = new Set(), singleHolDates = new Set();

    for (let ds of sorted) {
      if (visited.has(ds)) continue;
      let grp = [ds], cur = ds;
      while (holSet.has(addDays(cur, 1))) { cur = addDays(cur, 1); grp.push(cur); }
      grp.forEach(d => visited.add(d));

      let isCny = grp.some(d => /除夕|春節|初一|初二|初三|初四|初五/.test(descMap[d] || ""));
      let hasHolidayName = grp.some(d => (descMap[d] || "") !== "" && (descMap[d] || "") !== "周末");

      if (isCny) {
        cnyDates.add(addDays(grp[0], -2));
        cnyDates.add(addDays(grp[0], -1));
        grp.forEach(d => cnyDates.add(d));
      } else if (grp.length >= 2 && hasHolidayName) {
        holDates.add(addDays(grp[0], -1));
        grp.forEach(d => holDates.add(d));
      } else if (grp.length === 1 && hasHolidayName) {
        let dow = new Date(ds + "T12:00:00").getDay();
        if (dow === 2) {
          [-4, -3, -2, -1, 0].forEach(offset => holDates.add(addDays(ds, offset)));
        } else if (dow === 4) {
          [-1, 0, 1, 2, 3].forEach(offset => holDates.add(addDays(ds, offset)));
        } else if (dow >= 1 && dow <= 4) {
          singleHolDates.add(addDays(ds, -1));
          singleHolDates.add(ds);
        }
      }
    }

    D.wknd_hol = D.wknd_hol || [];
    let addCny = [...cnyDates].filter(d => !D.cny.includes(d)).sort();
    let addHol = [...holDates].filter(d => !cnyDates.has(d) && !D.hol.includes(d)).sort();
    let addSingle = [...singleHolDates].filter(d => !cnyDates.has(d) && !holDates.has(d) && !D.wknd_hol.includes(d)).sort();

    if (!addCny.length && !addHol.length && !addSingle.length) {
      alert(`✅ ${y} 年政府行事曆已全數在清單中，無需重複匯入！`);
      return;
    }

    let msg = `偵測到 ${y} 年行事曆可匯入項目：\n\n` +
      `🧨 春節（含除夕前2天 T-2）：${addCny.length} 天\n${addCny.join(", ") || "無"}\n\n` +
      `🏮 連假（含前1天 T-1 與請一休四串接）：${addHol.length} 天\n${addHol.join(", ") || "無"}\n\n` +
      `📅 單日國定假日（含前1天 T-1 算假日價）：${addSingle.length} 天\n${addSingle.join(", ") || "無"}\n\n` +
      `確定要自動匯入並套用嗎？（不會更動特殊營業時間，匯入後請記得按「儲存並發布更新」）`;

    if (!confirm(msg)) return;

    D.cny = [...new Set([...D.cny, ...addCny])].sort();
    D.hol = [...new Set([...D.hol, ...addHol])].filter(d => !D.cny.includes(d)).sort();
    D.wknd_hol = [...new Set([...D.wknd_hol, ...addSingle])].filter(d => !D.cny.includes(d) && !D.hol.includes(d)).sort();

    renderAdminDates();
    calc();
    alert(`✅ 已成功匯入 ${y} 年行事曆！請確認無誤後點擊「💾 儲存並發布更新」寫入雲端。`);
  } catch (e) {
    alert("❌ 匯入失敗：" + e.message);
  } finally {
    btn.disabled = false; btn.textContent = oldTxt;
  }
}

async function saveAdmin() {
  let url = gasIn.value.trim();
  if (!url || !url.includes("/macros/")) return alert("請填入正確的 Google Apps Script Web App 網址！");
  let pwd = prompt("請再次輸入管理員密碼以確認儲存並發布更新：", adminPwd);
  if (pwd === null) return;
  if (!pwd.trim()) return alert("密碼不可為空！");
  adminPwd = pwd.trim();

  document.querySelectorAll(".num-in").forEach(el => {
    let r = Number(el.dataset.r), c = Number(el.dataset.c), v = Number(el.value);
    if (!isNaN(v)) D.cars[r][c] = v;
  });
  D.gas_url = url;

  let oldTxt = saveBtn.textContent;
  saveBtn.disabled = true; saveBtn.textContent = "⏳ 儲存發布中...";
  try {
    let res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "saveConfig", password: adminPwd, config: D })
    });
    let j = await res.json();
    if (j.error) throw new Error(j.error);
    srcBadge.textContent = "● 雲端最新價格";
    srcBadge.style.color = "#15803d";
    alert("✅ 儲存成功！所有裝置重新整理後將立即套用最新價格與連假設定。");
    toggleAdmin();
    calc();
  } catch (e) {
    alert("❌ 儲存失敗：" + e.message);
  } finally {
    saveBtn.disabled = false; saveBtn.textContent = oldTxt;
  }
}

async function init() {
  D = await (await fetch("price.json?v=" + Date.now())).json();

  let n = new Date(), tmr = new Date(n.getTime() + 864e5);
  sD.value = fmt(n); eD.value = fmt(tmr);
  sT.value = eT.value = "10:00";
  gStart = sD.value;
  car.innerHTML = D.cars.map((c, i) => `<option value="${i}">${c[1]}</option>`).join("");
  initAddonBar();
  renderPriceTable();
  calc();

  try {
    let r = await (await fetch(`${gasUrl()}?action=getConfig&t=${Date.now()}`)).json();
    if (r.config && r.config.cars) {
      D = r.config;
      srcBadge.textContent = "● 雲端最新價格";
      srcBadge.style.color = "#15803d";
      car.innerHTML = D.cars.map((c, i) => `<option value="${i}">${c[1]}</option>`).join("");
      renderPriceTable();
      calc();
    }
  } catch (e) {}

  try {
    let r = await (await fetch(`${gasUrl()}?t=${Date.now()}`)).json();
    EV = r.events || [];
    calStat.textContent = `● 已同步 (${EV.length}筆預約)`;
    calStat.style.color = "#15803d";
    checkStock(); renderGantt();
  } catch (e) {
    calStat.textContent = "● 離線模式";
    calStat.style.color = "#b45309";
    renderGantt();
  }
}
init();
// === 甘特圖顯示修復補丁（請直接貼在 app.js 最底部）===
(function fixGanttPatch() {
  const _origRenderGantt = renderGantt;
  renderGantt = function () {
    if (!D) return;
    let tbl = document.getElementById("ganttTbl") || document.querySelector("#gantt table");
    if (!tbl && typeof calStat !== "undefined") {
      let card = calStat.closest(".card") || calStat.parentElement?.parentElement;
      if (card) {
        let wrap = document.createElement("div");
        wrap.style.cssText = "overflow-x:auto;margin-top:10px;";
        wrap.innerHTML = `<table id="ganttTbl" style="width:100%;border-collapse:collapse;font-size:12px;text-align:center;"></table>`;
        card.appendChild(wrap);
        tbl = document.getElementById("ganttTbl");
      }
    }
    if (!tbl) return;
    window.ganttTbl = tbl;
    _origRenderGantt();
  };
  if (D) renderGantt();
})();
