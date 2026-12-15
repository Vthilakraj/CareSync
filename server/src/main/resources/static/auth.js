import {
  $,
  api,
  brand,
  button,
  esc,
  errorHtml,
  icon,
  modal,
  post,
  roleName,
  state,
  toast,
} from "./ui.js";

const feature = (ic, title, description) =>
  `<div class="benefit">${icon(ic, 23)}<div><b>${title}</b><small>${description}</small></div></div>`;
const field = (name, title, attrs, ic, placeholder) =>
  `<label>${title}<span class="entry">${icon(ic, 17)}<input required name="${name}" placeholder="${placeholder}" ${attrs}></span></label>`;
function secret(confirm, signup) {
  const name = confirm ? "confirmPassword" : "password";
  return `<label for="${name}">${confirm ? "Confirm password" : "Password"}</label><div class="entry">${icon("lock-keyhole", 17)}<input type="password" id="${name}" name="${name}" required autocomplete="${signup ? "new-password" : "current-password"}" ${signup ? 'minlength="12" maxlength="72"' : ""} placeholder="${confirm ? "Repeat password" : signup ? "At least 12 characters" : "Enter your password"}">${button("reveal", "Show", null, "link", name)}</div>`;
}

export function login(signup = false, message = "", username = "") {
  state.me = null;
  state.result = null;
  document.title = "CareSync · " + (signup ? "Sign up" : "Login");
  const { demo, portable } = state.auth;
  const user = field(
    "username",
    "Username",
    'autocomplete="username" ' +
      (signup ? 'pattern="[A-Za-z0-9_]{4,30}" title="Use 4–30 letters, digits or underscores"' : ""),
    "user-round",
    signup ? "Choose a username" : "Enter your username",
  );
  const switcher = (flag, title) =>
    `<button type="button" data-do="auth-tab" data-id="${flag}" aria-pressed="${signup === (flag === "signup")}">${title}</button>`;
  $("#app").innerHTML = `<main class="access"><div class="auth-card">
 <section class="intro">${brand}
 <div class="purpose">${icon("stethoscope", 54)}<h2>Better care.<br>Better tomorrow.</h2>
 <p>Review diabetes readmission risk and coordinate care after discharge.</p>
 ${feature("chart-no-axes-combined", "Readmission risk", "Review estimates for each hospital stay.")}
 ${feature("users", "Patient records", "Find assessments and previous visits.")}
 ${feature("heart-handshake", "Patient guidance", "Discuss practical steps for care at home.")}
 ${feature("calendar-check", "Follow-up", "Assign tasks and track clinical reviews.")}</div>
 <small>${icon("flask-conical", 16)} Academic project · Fictional patients only</small></section>
 <section class="access-body">
 <div class="access-tabs">${switcher("login", "Login")}${switcher("signup", "Sign Up")}</div>
 <h1>${signup ? "Create account" : "Welcome back"}</h1>
 <p>${signup ? (demo ? "Use fictional details and a unique demo password." : "An administrator must approve your role before login.") : "Sign in to your CareSync workspace."}</p>
 ${message ? `<div class="auth-note" role="status">${esc(message)}</div>` : ""}
 <form method="post" id="${signup ? "signup" : "login"}">
 ${
   signup
     ? `${field("fullName", "Full name", 'minlength="2" maxlength="80" autocomplete="off"', "user-round", "Enter your full name")}
 ${field("email", "Email address", 'type="email" maxlength="254" autocomplete="off"', "mail", "name@example.org")}
 <div class="auth-row">${user}${field("phone", "Phone number", 'type="tel" inputmode="numeric" maxlength="10" pattern="[0-9]{10}" title="Enter 10 digits" autocomplete="off"', "circle-user-round", "10 digits")}</div>
 <label>Requested role<select name="role" required><option value="">Select your role</option><option value="DOCTOR">Doctor</option><option value="STAFF">Care staff</option></select></label>`
     : user
 }
 <div>${secret(false, signup)}</div>
 ${signup ? `<div>${secret(true, true)}</div>${portable ? "<small>Demo accounts stay in this tab only. Use a temporary password. Email and phone are not saved.</small>" : ""}` : `<div class="auth-links"><label><input type="checkbox" name="remember"> Remember username</label>${button("forgot", "Forgot password?", null, "link")}</div>`}
 ${errorHtml}
 <button class="btn primary" type="submit">${signup ? "Create account" : "Login to dashboard"} ${icon("arrow-right", 18)}</button></form>
 ${demo && !signup ? `<div class="demo-credentials"><b>Dr. Nivas Puli · Demo login</b><div>Username <strong>nivas</strong> &nbsp; Password <strong>CareSync@123</strong></div>${button("fill-login", "Fill demo credentials", "key-round", "link")}</div>` : ""}
 <div class="auth-bottom">${signup ? "Already registered?" : "New to CareSync?"} ${button("auth-tab", signup ? "Login" : "Sign up", null, "link", signup ? "login" : "signup")}</div>
 </section></div></main>`;
  if (!signup) {
    const f = $("#login").elements;
    f.username.value = username;
    try {
      const saved = localStorage.getItem("careSyncUsername");
      if (saved && !username) {
        f.username.value = saved;
        f.remember.checked = true;
      }
    } catch {}
  }
}
export async function register(data) {
  if (data.password !== data.confirmPassword) throw Error("Passwords do not match.");
  if (!data.password.trim() || new TextEncoder().encode(data.password).length > 72)
    throw Error("Use a nonblank password of at most 72 UTF-8 bytes.");
  delete data.confirmPassword;
  data.fullName = data.fullName.trim();
  data.username = data.username.trim().toLowerCase();
  const response = await post("auth/signup", data);
  login(
    false,
    response.pending
      ? "Request sent. Wait for administrator approval before signing in."
      : "Account created. Sign in with your new password.",
    data.username,
  );
}
export async function signIn(data) {
  const name = data.username.trim().toLowerCase();
  if (state.auth.demo && name === "nivas" && data.password === "CareSync@123")
    await post("auth/demo?role=DOCTOR");
  else
    await post(
      "auth/login",
      new URLSearchParams({
        username: state.auth.demo && !state.auth.portable ? "demo-join-" + name : name,
        password: data.password,
      }),
    );
  try {
    if (data.remember) localStorage.setItem("careSyncUsername", name);
    else localStorage.removeItem("careSyncUsername");
  } catch {}
}
export async function requests() {
  const list = await api("auth/requests");
  modal(
    "Account requests",
    `<div class="modal-body"><p>Verify identity and requested role before approving access. Rejecting removes the pending account.</p>${list.map((u) => `<div class="record"><h3>${esc(u.display_name)} · ${roleName(u.user_role)}</h3><p>${esc(u.username)} · ${esc(u.email)} · ${esc(u.phone)}</p><div class="buttons">${button("grant", "Approve", "check", "btn small primary", u.id)}${button("reject", "Reject", "x", "btn small", u.id)}</div></div>`).join("") || "<p>No pending requests.</p>"}</div>`,
    true,
  );
}
export async function accessAction(a, id, el) {
  switch (a) {
    case "auth-tab":
      return login(id === "signup");
    case "fill-login":
      $("#login").elements.username.value = "nivas";
      $("#password").value = "CareSync@123";
      return;
    case "forgot":
      return modal(
        "Password help",
        `<div class="modal-body"><p>${state.auth.demo ? "Use the demo login shown on the page. Temporary demo passwords cannot be recovered." : "Contact your administrator to reset your password or check your pending request."}</p></div>`,
      );
    case "reveal": {
      const input = $("#" + id);
      input.type = input.type === "password" ? "text" : "password";
      el.textContent = input.type === "password" ? "Show" : "Hide";
      return;
    }
    case "requests":
      return requests();
    case "grant":
    case "reject":
      if (
        !window.confirm(
          a === "grant" ? "Approve this account and requested role?" : "Remove this pending account?",
        )
      )
        return;
      await post("auth/requests/" + id + "/" + (a === "grant" ? "approve" : "reject"));
      toast("Request processed.");
      return requests();
  }
}
