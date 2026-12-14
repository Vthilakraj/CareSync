export const $ = (s, parent = document) => parent.querySelector(s);
export const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
export const icon = (name, n = 19) =>
  `<svg width="${n}" height="${n}" class="icon" aria-hidden="true"><use href="/icons.svg#${name}"/></svg>`;
export const state = {
  me: null,
  auth: null,
  page: 0,
  days: 7,
  owners: [],
  filter: {},
  route: "dashboard",
};
export const doctor = () => state.me?.user_role === "DOCTOR";
export const team = () => state.me?.user_role !== "ADMIN";
export const reporting = () => state.me?.user_role !== "STAFF";
export const words = (s) =>
  String(s || "")
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
export const pct = (p) => (100 * p).toFixed(1) + "%";
export const dateKey = (offset = 0, base = new Date()) =>
  new Date(+new Date(base) + 86400000 * offset).toISOString().slice(0, 10);
export const fmt = (s, options = { month: "short", day: "numeric", year: "numeric" }) =>
  s
    ? new Date(s.length === 10 ? s : s.endsWith("Z") ? s : s + "Z").toLocaleDateString("en-US", {
        ...options,
        timeZone: "UTC",
      })
    : "—";
export const time = (s) =>
  fmt(s, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const age = (s) =>
  s?.replace(/\[(\d+)-(\d+)\)/, (_, lo, hi) => lo + "–" + (Number(hi) - 1)) || "";
export const num = (n) => Number(n).toLocaleString("en-US");
export const brand = `<a href="#dashboard" class="brand"><img src="/mark.svg" width="37" height="37" alt=""><span>Care<span>Sync</span></span></a>`;
export const button = (action, label, ic, cls = "btn", id = "") =>
  `<button type="button" class="${cls}" data-do="${action}" data-id="${id}">${ic ? icon(ic, 17) : ""}${label}</button>`;
export const newAssessment = (id = "") =>
  team() ? button("new", "New assessment", "plus", "btn primary", id) : "";
export const badge = (level, txt = "") =>
  level ? `<span class="pill ${esc(level)}"><i></i>${esc(txt || words(level))}</span>` : "—";
export const initials = (name) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(-2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();
export const person = (p) =>
  `<div class="person"><span class="avatar tone${(p.patient_id || p.id || 0) % 6}">${esc(initials(p.name))}</span><div><b>${esc(p.name)}</b><small>${esc(p.patient_code || p.code)}</small></div></div>`;
export const dot = (color) => `<i class="dot" style="--dot:${color}"></i>`;
export const riskColor = { LOW: "#10b39a", MEDIUM: "#f6ac36", HIGH: "#f56572" };
export const empty = (t = "No records found", s = "Try another search or filter.") =>
  `<div class="empty">${icon("inbox", 32)}<h3>${esc(t)}</h3>${esc(s)}</div>`;
export const link = (to, label) =>
  `<a href="#${to}" class="link">${label}${icon("arrow-right", 15)}</a>`;
export const heading = (title, desc, actions = "") =>
  `<div class="page-head"><div><h1>${esc(title)}</h1><p>${esc(desc)}</p></div><div class="buttons">${actions}</div></div>`;
export const back = (path, text) =>
  `<a class="back" href="#${path}">${icon("arrow-left", 16)}${text}</a>`;
export const options = (arr, value = "") =>
  arr
    .map((x) => {
      let [v, t] = Array.isArray(x) ? x : [x, x];
      return `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(t)}</option>`;
    })
    .join("");
export const row = (target, cells) =>
  `<tr data-route="${target}">${cells.map((c, i) => `<td>${i === 0 && target ? `<a href="#${target}">${c}</a>` : c}</td>`).join("")}${target ? `<td>${icon("chevron-right", 17)}</td>` : ""}</tr>`;
export const table = (headers, rows, cls = "", click = true) =>
  rows.length
    ? `<div class="table-wrap"><table class="${cls}"><thead><tr>${headers.map((t) => `<th>${t}</th>`).join("")}${click ? '<th aria-label="Open"></th>' : ""}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`
    : empty();
export const pager = (d) =>
  d.total
    ? `<div class="pager"><span>${d.page * d.size + 1}–${Math.min(d.total, (d.page + 1) * d.size)} of ${num(d.total)}</span><div class="buttons">${[-1, 1].map((n) => `<button class="btn small" data-do="page" data-id="${n}" ${(n < 0 ? !d.page : (d.page + 1) * d.size >= d.total) ? "disabled" : ""}>${n < 0 ? "Previous" : "Next"}</button>`).join("")}</div></div>`
    : "";
export function toast(message, bad = false) {
  const el = $("#toast");
  el.textContent = message;
  el.className = bad ? "show error" : "show";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (el.className = ""), 3700);
}
export async function api(path, method = "GET", body) {
  const headers = { Accept: "application/json" };
  if (method !== "GET" && state.auth) headers[state.auth.header] = state.auth.token;
  if (body && !(body instanceof URLSearchParams)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  const res = await fetch("/api/" + path, { method, headers, body });
  const data = await res.text();
  let parsed;
  try {
    parsed = data ? JSON.parse(data) : null;
  } catch {
    throw Error("The service is unavailable. Please retry.");
  }
  if (!res.ok) {
    if (res.status === 401 && state.me) {
      sessionStorage.signedOut = "yes";
      location.reload();
    }
    throw Error(parsed?.error || "Request failed. Please refresh and retry.");
  }
  return parsed;
}
export const post = (url, data) => api(url, "POST", data);
export const getPage = (resource, params = {}) =>
  api(resource + "?" + new URLSearchParams({ page: state.page, ...params }));
export function modal(title, body, wide = false) {
  const d = $("#modal");
  d.className = wide ? "wide" : "";
  d.innerHTML = `<div class="modal-head"><h2 id="modal-title">${esc(title)}</h2><button type="button" class="iconbtn" data-do="close" aria-label="Close dialog">${icon("x")}</button></div>${body}`;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
  const a = $("[autofocus]", d);
  if (a) a.focus();
}
export const close = () => $("#modal").close();
export const errorHtml = '<div class="form-error" role="alert"></div>';
export const nav = (route) => {
  if (location.hash.slice(1) === route) window.dispatchEvent(new Event("hashchange"));
  else location.hash = route;
};
export const roleName = (role) =>
  ({ DOCTOR: "Doctor", ADMIN: "Administrator", STAFF: "Care staff" })[role];
