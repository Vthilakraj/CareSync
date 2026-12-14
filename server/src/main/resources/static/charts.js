import {
  $,
  icon,
  esc,
  state,
  api,
  dateKey,
  num,
  fmt,
  heading,
  newAssessment,
  link,
  riskColor as colors,
  dot,
  empty,
  reporting,
} from "./ui.js";

const bands = Object.keys(colors);
const names = { LOW: "Low risk", MEDIUM: "Medium risk", HIGH: "High risk" };
const field = (b) => b.toLowerCase() + "_count";
const sum = (a, k) => a.reduce((n, r) => n + (+r[k] || 0), 0);
const chartId = (() => {
  let n = 0;
  return () => "grad" + ++n;
})();
function curve(points) {
  // Horizontal tangents at turning points keep the curve between recorded values.
  return points.reduce((d, [x, y], i) => {
    if (!i) return `M${x} ${y}`;
    let [a, b] = points[i - 1],
      dx = (x - a) * 0.46;
    return d + ` C${a + dx} ${b},${x - dx} ${y},${x} ${y}`;
  }, "");
}
function series(points, color, bottom, alpha, width, markers = false) {
  const id = chartId(),
    d = curve(points);
  return `<defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${color}" stop-opacity="${alpha}"/><stop offset="100%" stop-color="${color}" stop-opacity="0.01"/></linearGradient></defs>
 <path d="${d} L${points.at(-1)[0]} ${bottom} H${points[0][0]}Z" fill="url(#${id})"/>
 <path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
 ${markers ? points.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.7" fill="white" stroke="${color}" stroke-width="2.2"/>`).join("") : ""}`;
}
function spark(nums, color) {
  let lo = Math.min(...nums),
    hi = Math.max(...nums);
  const points = nums.map((n, i) => [
    2 + (96 * i) / (nums.length - 1 || 1),
    30 - ((n - lo) * 25) / (hi - lo || 1),
  ]);
  return `<svg viewBox="0 0 100 40" class="spark" aria-hidden="true" preserveAspectRatio="none">${series(points, color, 40, 0.22, 2)}</svg>`;
}
function card(title, value, foot, data, ic, color, to) {
  return `<a class="panel stat" href="#${to}" style="--accent:${color}"><div class="stat-label"><span class="tile">${icon(ic, 20)}</span>${title}</div>
 <div class="stat-data"><strong>${num(value)}</strong>${spark(data, color)}</div><small>${foot}</small></a>`;
}
function donut(rows) {
  let total = sum(rows, "total"),
    a = 0;
  return `<div class="panel distribution"><div class="panel-head"><h2>Risk distribution</h2><button class="iconbtn" data-do="help" aria-label="About the risk bands">${icon("circle-help", 17)}</button></div>
 <div class="dist-inner"><div class="ring"><svg viewBox="0 0 160 160" role="img" aria-label="Risk distribution">${
   total
     ? bands
         .map((b) => {
           let size = (sum(rows, field(b)) / total) * 100;
           let dash = Math.max(0, size - (size === 100 ? 0 : Math.min(0.8, size / 3)));
           let out = `<circle r="66" cx="80" cy="80" pathLength="100" fill="none" stroke="${colors[b]}" stroke-width="20" stroke-dasharray="${dash} ${100 - dash}" stroke-dashoffset="-${a}" transform="rotate(-90 80 80)"/>`;
           a += size;
           return out;
         })
         .join("")
     : '<circle r="66" cx="80" cy="80" fill="none" stroke="#eef2f5" stroke-width="20"/>'
 }</svg>
 <div><strong>${num(total)}</strong><small>Assessments</small></div></div>
 <div class="dist-key">${bands
   .map((b) => {
     let n = sum(rows, field(b));
     return `<div>${dot(colors[b])}${names[b]}<b>${num(n)}</b><span>${(total ? (n / total) * 100 : 0).toFixed(1)}%</span></div>`;
   })
   .join("")}</div></div></div>`;
}
export function drawChart() {
  let host = $("#plot");
  if (!host) return;
  let rows = state.rows,
    active = bands.filter((b) => !state.hidden?.has(b));
  let w = host.clientWidth,
    h = host.clientHeight,
    left = 27,
    right = w - 22,
    top = 10,
    base = h - 31;
  if (w < 90) return;
  let max = Math.max(5, ...rows.flatMap((r) => active.map((b) => +r[field(b)] || 0)));
  let step = Math.ceil(max / 5),
    x = (i) => (rows.length === 1 ? w / 2 : left + ((right - left) * i) / (rows.length - 1)),
    y = (n) => base - ((base - top) * n) / (step * 5);
  const line = (n) =>
    `<text x="0" y="${y(n) + 4}">${n}</text><line x1="${left}" x2="${right}" y1="${y(n)}" y2="${y(n)}" stroke="#e7ebef" stroke-dasharray="4 4"/>`;
  const ticks = Math.min(rows.length, w < 440 ? 4 : 7);
  const tickLabels = Array.from({ length: ticks }, (_, n) => {
    let i = Math.round(((rows.length - 1) * n) / (ticks - 1 || 1));
    return `<text x="${x(i)}" y="${h - 5}" text-anchor="middle">${fmt(rows[i].day_key, { month: "short", day: "numeric" })}</text>`;
  });
  host.innerHTML = `<svg viewBox="0 0 ${w} ${h}">${[0, 1, 2, 3, 4, 5].map((n) => line(n * step)).join("")}${tickLabels.join("")}
 ${active
   .map((b) =>
     series(
       rows.map((r, i) => [x(i), y(r[field(b)] || 0)]),
       colors[b],
       base,
       0.12,
       2.6,
       rows.length <= 14,
     ),
   )
   .join("")}</svg>
 <div class="plot-tip" hidden></div>`;
  const tip = $(".plot-tip", host);
  let current = 0;
  function show(i) {
    const r = rows[i];
    current = i;
    tip.innerHTML = `<b>${fmt(r.day_key)}</b>${active.map((b) => `<div>${dot(colors[b])}${names[b]}<b>${r[field(b)] || 0}</b></div>`).join("")}`;
    tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(x(i) - 75, w - 161)) + "px";
  }
  host.onpointermove = (e) =>
    show(
      Math.max(
        0,
        Math.min(
          rows.length - 1,
          Math.round(
            ((e.clientX - host.getBoundingClientRect().left - left) / (right - left)) *
              (rows.length - 1),
          ),
        ),
      ),
    );
  host.onpointerleave = host.onblur = () => (tip.hidden = true);
  host.onfocus = () => show(current);
  host.onkeydown = (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      show(Math.max(0, Math.min(rows.length - 1, current + (e.key === "ArrowRight" ? 1 : -1))));
    }
    if (e.key === "Escape") tip.hidden = true;
  };
}
function graph(rows) {
  state.hidden = new Set();
  state.rows = rows;
  return `<div class="panel trend"><div class="panel-head"><h2>Assessment trends</h2><div class="key">${bands.map((b) => `<button data-do="series" data-id="${b}" aria-pressed="true">${dot(colors[b])}${names[b]}</button>`).join("")}</div></div>
 <div id="plot" tabindex="0" role="group" aria-label="Daily assessments by risk. Use arrow keys to explore."></div></div>`;
}
export async function dashboard(report = false) {
  const { from, to } =
    report && state.range ? state.range : { from: dateKey(1 - state.days), to: dateKey() };
  const query = new URLSearchParams({ from, to });
  const d = await api("analytics?" + query);
  const days = 1 + Math.round((new Date(to) - new Date(from)) / 86400000);
  const map = (a) => Object.fromEntries(a.map((r) => [r.day_key, r]));
  const byDay = map(d.series),
    regs = map(d.registrations),
    tasks = map(d.tasks);
  const rows = Array.from({ length: days }, (_, i) => {
    const date = dateKey(i - days + 1, to);
    return {
      day_key: date,
      ...byDay[date],
      registered: regs[date]?.total || 0,
      open: tasks[date]?.total || 0,
    };
  });
  const t = sum(rows, "total");
  const values = (k) => rows.map((r) => Number(r[k] || 0));
  const share = (n) => (t ? ((n * 100) / t).toFixed(1) + "%" : "0%");
  const period = `<label class="period">${icon("calendar-days", 16)}<select id="period" aria-label="Time period">${[7, 14, 30].map((n) => `<option value="${n}" ${state.days === n ? "selected" : ""}>Last ${n} days</option>`).join("")}</select>${icon("chevron-down", 15)}</label>`;
  let top = heading("Dashboard", "Diabetes readmission overview", period + newAssessment());
  let cards = [
    card(
      "Total patients",
      d.patients,
      `<em>${icon("arrow-up-right", 14)}${num(sum(rows, "registered"))}</em> new in ${days} days`,
      values("registered"),
      "users",
      "#0aab96",
      "patients",
    ),
    card(
      "High risk",
      sum(rows, "high_count"),
      `<em>${share(sum(rows, "high_count"))}</em> of assessments`,
      values("high_count"),
      "triangle-alert",
      "#f26070",
      "assessments/high",
    ),
    card(
      "Pending reviews",
      sum(rows, "pending"),
      "Awaiting clinician",
      values("pending"),
      "clipboard-list",
      "#f2a226",
      "assessments/pending",
    ),
    card(
      "Open tasks",
      sum(rows, "open"),
      "In action plans",
      values("open"),
      "list-checks",
      "#8471e9",
      "tasks",
    ),
  ];
  if (report) {
    top = heading(
      "Reports",
      "Assessment and follow-up activity by assessment date.",
      reporting()
        ? `<a class="btn primary" href="/api/reports/risk.csv?${query}">${icon("download", 17)}Export CSV</a>`
        : "",
    );
    top += `<form class="panel toolbar" id="dates"><label>From<input name="from" type="date" required value="${from}" max="${dateKey()}"></label>
    <label>To<input name="to" type="date" required value="${to}" max="${dateKey()}"></label><button class="btn" type="submit">Apply dates</button></form>`;
    cards = [
      card(
        "Assessments",
        t,
        "Encounter scores",
        values("total"),
        "chart-column",
        "#09ae96",
        "assessments",
      ),
      card(
        "Predicted YES",
        sum(rows, "yes_count"),
        share(sum(rows, "yes_count")) + " of scores",
        values("yes_count"),
        "activity",
        "#8170eb",
        "assessments",
      ),
      card(
        "Reviews recorded",
        t - sum(rows, "pending"),
        "With a disposition",
        rows.map((r) => (r.total || 0) - (r.pending || 0)),
        "clipboard-check",
        "#099fb3",
        "assessments/reviewed",
      ),
      card(
        "Observed returns",
        sum(rows, "readmissions"),
        `Of ${sum(rows, "observations")} known outcomes`,
        values("readmissions"),
        "history",
        "#f36571",
        "assessments",
      ),
    ];
  }
  $("#task-count").textContent = d.open || "";
  $("#bell").classList.toggle("notify", !!d.pending);
  return (
    top +
    `<section class="metrics">${cards.join("")}</section><section class="charts">${graph(rows)}${donut(rows)}</section>` +
    (report
      ? `<div class="panel list"><div class="panel-head"><h2>Daily breakdown</h2></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Assessments</th><th>Low</th><th>Medium</th><th>High</th><th>Pending review</th><th>Open tasks</th></tr></thead><tbody>${rows
          .toReversed()
          .map(
            (r) =>
              `<tr><td>${fmt(r.day_key)}</td>${["total", "low_count", "medium_count", "high_count", "pending", "open"].map((k) => `<td>${r[k] || 0}</td>`).join("")}</tr>`,
          )
          .join("")}</tbody></table></div></div>`
      : "")
  );
}
