import { openAssistant, openGuide, answer } from "./guide.js";
import {
  $,
  state,
  esc,
  api,
  post,
  brand,
  icon,
  button,
  link,
  words,
  toast,
  nav,
  modal,
  close,
  errorHtml,
  roleName,
  person,
  badge,
  empty,
  reporting,
  initials,
} from "./ui.js";
import { page } from "./views.js";
import { drawChart } from "./charts.js";
import { choose, search, example, urgent, patientForm, planForm, save, help } from "./forms.js";

const routes = {
  dashboard: ["layout-dashboard", "Dashboard"],
  patients: ["users", "Patients"],
  assessments: ["clipboard-list", "Assessments"],
  tasks: ["list-checks", "Action plans"],
  follow: ["calendar-clock", "Follow-ups"],
  reports: ["chart-no-axes-combined", "Reports"],
  audit: ["history", "Audit log"],
};
const parts = Object.assign(Object.create(null), { patient: "patients", assessment: "assessments" });
const demoRoles = ["DOCTOR", "STAFF", "ADMIN"];
const demoButtons = (exclude) =>
  demoRoles
    .filter((r) => r !== exclude)
    .map((r) =>
      button(
        "switch",
        roleName(r),
        r === "DOCTOR" ? "stethoscope" : r === "STAFF" ? "users" : "shield-check",
        "btn small",
        r,
      ),
    )
    .join("");
let pass = 0,
  timer;
function login() {
  state.me = null;
  $("#app").innerHTML =
    `<main class="login"><section class="panel">${brand}<h1>Welcome back</h1><p>Sign in to your CareSync workspace.</p><form id="login">
 <label>Username<input autocomplete="username" required name="username" autofocus></label>
 <label>Password<input autocomplete="current-password" type="password" required name="password"></label>
 ${errorHtml}<button type="submit" class="btn primary">Sign in ${icon("arrow-right", 16)}</button></form>
 ${state.auth.demo ? `<div class="demo-login"><h3>Explore the demo</h3><p>Choose a role to try the synthetic workspace.</p><div class="buttons">${demoButtons()}</div></div>` : ""}</section></main>`;
}
async function start(demoRole) {
  state.auth = await api("csrf");
  if (demoRole || (state.auth.demo && !state.auth.authenticated && !sessionStorage.signedOut)) {
    await post("auth/demo?role=" + (demoRole || "DOCTOR"));
    state.auth = await api("csrf");
    delete sessionStorage.signedOut;
  }
  if (!state.auth.authenticated) return login();
  const user = (state.me = await api("auth/me"));
  const navLinks = (list) =>
    list
      .map(
        (key) =>
          `<a href="#${key}" data-nav="${key}">${icon(routes[key][0], 20)}${routes[key][1]}${key === "tasks" ? '<span id="task-count"></span>' : ""}</a>`,
      )
      .join("");
  $("#app").innerHTML =
    `<a class="skip" href="#main">Skip to content</a><button aria-label="Close navigation" class="shade" data-do="menu"></button>
 <aside class="sidebar">${brand}<nav><div class="nav-label">Workspace</div>${navLinks(["dashboard", "patients", "assessments", "tasks", "follow"])}
 <div class="nav-label">Insights</div>${navLinks(reporting() ? ["reports", "audit"] : ["reports"])}</nav>
 <div class="side-bottom"><div class="landscape"><b>${icon("flask-conical", 16)}Academic demo</b><span>Fictional patient data</span></div>
 ${button("help", "Help & resources", "circle-help", "side-help")}</div></aside>
 <div class="shell"><header><button class="iconbtn menu" data-do="menu" aria-label="Navigation">${icon("menu", 22)}</button>
 <div class="search-box"><label class="search">${icon("search", 19)}<input id="global-search" aria-label="Search all patients" placeholder="Search patients by name or ID..." autocomplete="off" maxlength="80"><kbd>Ctrl K</kbd></label><div id="suggestions" class="popover matches" hidden></div></div>
 <div class="spacer"></div><button class="iconbtn" id="bell" aria-label="Pending review notifications" data-do="alerts">${icon("bell", 22)}</button><div class="vr"></div>
 <div class="account"><button id="profile" data-do="profile" aria-label="Account menu" aria-expanded="false">
 <span class="avatar tone1">${esc(initials(user.display_name))}</span>
 <span><b>${esc(user.display_name)}</b><small>${roleName(user.user_role)}</small></span>${icon("chevron-down", 16)}</button>
 <div class="popover account-menu" hidden><b>${esc(user.display_name)}</b><small>${roleName(user.user_role)}</small>
 ${user.demo ? `<h4>Switch demo role</h4>${demoButtons(user.user_role)}` : ""}
 ${button("help", "Help & resources", "circle-help", "btn small")}${button("logout", "Sign out", "log-out", "btn small")}</div></div></header>
 <main id="main" tabindex="-1"></main></div>`;
  await route();
}
function hideMenus() {
  if (!state.me) return;
  $(".account-menu").hidden = true;
  $("#suggestions").hidden = true;
  $("#profile").setAttribute("aria-expanded", "false");
}
async function route() {
  if (!state.me) return;
  if (location.hash === "#main") return $("#main").focus();
  let [r, id] = location.hash.slice(1).split("/");
  if (!Object.hasOwn(routes, r) && !Object.hasOwn(parts, r)) r = "dashboard";
  if (parts[r] && !/^\d+$/.test(id)) r = parts[r];
  if (r === "audit" && !reporting()) r = "dashboard";
  state.route = r;
  state.id = id;
  state.page = 0;
  state.filter =
    r === "assessments"
      ? { high: { risk: "HIGH" }, pending: { review: "PENDING" }, reviewed: { review: "REVIEWED" } }[
          id
        ] || {}
      : {};
  document.body.classList.remove("nav-open");
  close();
  hideMenus();
  const section = parts[r] || r;
  for (const a of document.querySelectorAll("[data-nav]"))
    a.classList.toggle("active", a.dataset.nav === section);
  document.title = routes[section][1] + " · CareSync";
  await refresh(true);
}
async function refresh(top = false) {
  const token = ++pass,
    main = $("#main");
  const wait = setTimeout(() => {
    if (pass === token) main.innerHTML = '<div class="loading" role="status">Loading workspace…</div>';
  }, 220);
  try {
    const html = await page(state.route, state.id);
    if (token !== pass) return;
    main.innerHTML = html;
    if (top) window.scrollTo(0, 0);
    drawChart();
    if (!["dashboard", "reports"].includes(state.route)) {
      const data = await api("counts");
      if (token === pass) {
        $("#task-count").textContent = data.open || "";
        $("#bell").classList.toggle("notify", !!data.pending);
      }
    }
  } catch (err) {
    if (pass === token)
      main.innerHTML = `<div class="panel empty"><h2>${esc(err.message)}</h2>${button("retry", "Try again", "refresh-cw")}</div>`;
  } finally {
    clearTimeout(wait);
  }
}
state.refresh = refresh;
async function action(el) {
  const { do: a, id } = el.dataset;
  if (a !== "profile") hideMenus();
  switch (a) {
    case "switch":
      close();
      history.replaceState(null, "", "#dashboard");
      return start(id);
    case "profile":
      $(".account-menu").hidden = !$(".account-menu").hidden;
      $("#profile").setAttribute("aria-expanded", String(!$(".account-menu").hidden));
      return;
    case "menu":
      document.body.classList.toggle("nav-open");
      return;
    case "retry":
      return refresh();
    case "ask":
      return openAssistant();
    case "handout":
      return openGuide();
    case "print-guide":
      return window.print();
    case "ask-topic":
      return answer("", id);
    case "help":
      return help();
    case "close":
      return close();
    case "logout":
      await post("auth/logout");
      sessionStorage.signedOut = "yes";
      location.replace("/");
      return;
    case "series": {
      const hidden = state.hidden;
      if (hidden.has(id)) hidden.delete(id);
      else if (hidden.size < 2) hidden.add(id);
      el.setAttribute("aria-pressed", String(!hidden.has(id)));
      drawChart();
      return;
    }
    case "page":
      state.page += Number(id);
      return refresh(true);
    case "new":
      return choose(id);
    case "example":
      return example();
    case "register":
    case "edit":
    case "register-next":
      return patientForm(a === "edit", a === "register-next");
    case "patient":
      $("#global-search").value = "";
      return nav("patient/" + id);
    case "review":
    case "outcome":
    case "schedule":
    case "dismiss":
      return planForm(a, id);
    case "complete":
    case "approve":
      await api("tasks/" + id, "PATCH", { status: a === "complete" ? "COMPLETED" : "APPROVED" });
      toast("Task " + (a === "approve" ? "approved" : "completed"));
      return refresh();
    case "predict": {
      const p = await post("encounters/" + id + "/predictions");
      return nav("assessment/" + p.id);
    }
    case "alerts": {
      const items = await api("priorities");
      modal(
        "Pending reviews",
        `<div class="modal-body"><p>Highest estimated probabilities awaiting clinician review.</p><div class="matches">${items.length ? items.map((p) => `<a href="#assessment/${p.id}">${person(p)}${badge(p.risk)}</a>`).join("") : empty("All caught up", "No pending reviews.")}</div>${link("assessments/pending", "All pending reviews")}</div>`,
      );
    }
  }
}
document.addEventListener("click", async (e) => {
  const target = e.target.closest("[data-do]");
  if (target) {
    if (target.disabled) return;
    target.disabled = true;
    try {
      await action(target);
    } catch (err) {
      toast(err.message, true);
    } finally {
      target.disabled = false;
    }
    return;
  }
  if (!e.target.closest(".account,.search-box")) hideMenus();
  const anchor = e.target.closest("a");
  if (anchor) {
    if ($("#modal").open && !anchor.target) close();
    if (anchor.hash && anchor.hash === location.hash) route();
    return;
  }
  const tr = e.target.closest("tr[data-route]");
  if (tr?.dataset.route) nav(tr.dataset.route);
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target,
    data = Object.fromEntries(new FormData(f)),
    btn = $("button[type=submit]", f),
    err = $(".form-error", f);
  if (btn?.disabled) return;
  if (btn) btn.disabled = true;
  if (err) err.textContent = "";
  try {
    if (f.id === "ask-care") return answer(data.question);
    if (f.id === "login") {
      await post("auth/login", new URLSearchParams(data));
      delete sessionStorage.signedOut;
      await start();
    } else if (f.id === "filters") {
      state.page = 0;
      state.filter = data;
      await refresh();
    } else if (f.id === "dates") {
      if (data.from > data.to || new Date(data.to) - new Date(data.from) > 365 * 86400000)
        throw Error("Choose 1–366 days in chronological order.");
      state.range = data;
      await refresh();
    } else await save(f.dataset.form, data);
  } catch (error) {
    if (err) err.textContent = error.message;
    else toast(error.message, true);
  } finally {
    if (btn) btn.disabled = false;
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "period") {
    state.days = Number(e.target.value);
    refresh();
  }
  if (e.target.name === "urgent") urgent();
  if (e.target.matches("#filters select")) $("#filters").requestSubmit();
});
document.addEventListener("input", (e) => {
  const t = e.target;
  if (!["global-search", "lookup"].includes(t.id)) return;
  clearTimeout(timer);
  if (t.id === "global-search" && !t.value.trim()) {
    hideMenus();
    return;
  }
  timer = setTimeout(() => search(t.value, t.id === "lookup").catch((e) => toast(e.message, true)), 180);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    hideMenus();
    document.body.classList.remove("nav-open");
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && state.me) {
    e.preventDefault();
    $("#global-search").focus();
  }
  if (e.key === "Enter" && e.target.id === "global-search") {
    e.preventDefault();
    let match = $("#suggestions:not([hidden]) button");
    if (match) match.click();
  }
});
window.addEventListener("hashchange", route);
window.addEventListener("resize", drawChart);
start().catch((e) => {
  $("#app").innerHTML =
    `<div class="empty"><h2>${esc(e.message)}</h2><a class="btn" href="/">Reload</a></div>`;
});
