// Browser-only repository for the isolated, fictional demonstration.
import model from "../model-artifacts/logistic.json" with { type: "json" };

import guideTopics from "../server/src/main/resources/patient-guide.json" with { type: "json" };
export function withGuide(p) {
  const guide = guideTopics.map(({ id, title, question, choices }) => {
    const choice = choices.find((c) =>
      Object.entries(c.when).every(([key, val]) => String(p[key]) === val),
    );
    return { id, title, question, instruction: choice.instruction };
  });
  return { ...p, guide };
}
const policy = { medium: 0.3, high: 0.7, threshold: model.demoThreshold };
const users = ["DOCTOR", "STAFF", "ADMIN"].map((user_role, i) => ({
  id: i + 1,
  user_role,
  display_name: ["Dr. Nivas Puli", "Alex Rivera", "Sam Taylor"][i],
  demo: true,
  policy,
}));
const ms = 86400000;
const iso = (n) => new Date(n).toISOString().slice(0, 19);
const date = (n) => iso(n).slice(0, 10);
const check = (test, reason) => {
  if (!test) throw Error(reason);
};
const opened = Date.now();
const today = date(opened);
const actions = [];
const people = [],
  assessments = [],
  audit = [];
let taskId = 0;
let me = null;
function log(event_action, target_id, at = opened) {
  audit.unshift({
    display_name: (me || users[0]).display_name,
    event_action,
    target_id,
    created_at: iso(at),
  });
}
export function score(f) {
  let z = model.intercept,
    index = 0;
  for (const [i, key] of model.numeric.entries()) {
    check(Number.isInteger(f[key]), "Enter each required count as a whole number.");
    z += ((f[key] - model.means[i]) / model.scales[i]) * model.weights[index++];
  }
  for (const [i, key] of model.categorical.entries()) {
    const choices = model.categories[i],
      active = choices.indexOf(f[key]);
    check(active >= 0, "Choose a value for each category.");
    z += model.weights[index + active];
    index += choices.length;
  }
  return z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
}
function plan(p, v, owner) {
  const tasks = [];
  function add(rule_code, title, reason) {
    tasks.push({
      id: ++taskId,
      rule_code,
      title,
      reason,
      status: "PENDING",
      due_at: null,
      owner_id: owner.id,
      display_name: owner.display_name,
      prediction_id: p.id,
    });
  }
  if (p.risk === "LOW")
    add(
      "EDUCATION",
      "Review discharge education",
      "Check understanding of the written plan and questions about care at home.",
    );
  if (p.risk === "MEDIUM")
    add("BARRIERS", "Review follow-up barriers", "Check for scheduling, access or transport concerns.");
  if (p.risk === "HIGH")
    add(
      "PRIORITY",
      "Prioritize clinician review",
      "Ask a clinician to review readiness and unresolved concerns.",
    );
  if (p.risk !== "LOW" || v.change === "Ch")
    add(
      "MEDICATION",
      "Verify medication understanding",
      "Check the clinician-approved medication list with the team.",
    );
  if (p.risk !== "LOW" || v.insulin !== "No")
    add(
      "MONITORING",
      "Confirm monitoring education",
      "Review understanding of the agreed glucose monitoring plan and who to contact.",
    );
  add(
    "FOLLOW_UP",
    "Coordinate follow-up",
    v.inpatient > 0
      ? "Prior inpatient visits recorded. Confirm arrangements with the clinician."
      : "Confirm the follow-up plan and appointment details.",
  );
  return tasks;
}
function assess(person, v, at) {
  check(
    v.urgent === false,
    "Urgent symptoms require immediate clinical assessment under local protocol.",
  );
  check(v.discharge && v.discharge <= today, "Select an eligible discharge date.");
  const f = {
    age: person.age_group,
    gender: person.gender,
    time_in_hospital: v.days,
    number_inpatient: v.inpatient,
    number_emergency: v.emergency,
    number_outpatient: v.outpatient,
    num_medications: v.medications,
    number_diagnoses: v.diagnoses,
    num_lab_procedures: v.labs,
    A1Cresult: v.a1c,
    max_glu_serum: v.glucose,
    insulin: v.insulin,
    change: v.change,
    diabetesMed: v.diabetesMed,
  };
  const probability = score(f),
    id = assessments.length + 1;
  const p = {
    ...f,
    id,
    encounter_id: id,
    prediction_id: id,
    patient_id: person.id,
    name: person.name,
    patient_code: person.patient_code,
    age_group: f.age,
    created_at: iso(at),
    discharged_at: v.discharge,
    a1c: v.a1c,
    glucose: v.glucose,
    med_change: v.change,
    diabetes_med: v.diabetesMed,
    probability,
    risk: probability >= policy.high ? "HIGH" : probability >= policy.medium ? "MEDIUM" : "LOW",
    threshold_value: policy.threshold,
    label: probability >= policy.threshold ? "YES" : "NO",
    model_version: model.version,
    mode: "TRAINED",
    disposition: null,
    reviews: [],
    observed_at: null,
    early_readmission: null,
  };
  p.tasks = plan(p, v, me || users[0]);
  assessments.push(p);
  Object.assign(person, { risk: p.risk, probability, assessed_at: p.created_at, prediction_id: id });
  return p;
}
// Same seeded sequence as the Java demo generator. Only fabricated cases are included.
function seed() {
  let x = 4567n ^ 0x5deece66dn;
  function bits(b) {
    x = (x * 0x5deece66dn + 11n) & ((1n << 48n) - 1n);
    return Number(x >> BigInt(48 - b));
  }
  function rand(lo, hi) {
    const n = hi - lo;
    if ((n & (n - 1)) === 0) return lo + (bits(32) & (n - 1));
    let a = bits(31);
    while (a - (a % n) + n - 1 >= 2 ** 31) a = bits(31);
    return lo + (a % n);
  }
  const first =
    "Amara James Olivia Arjun Aisha Daniel Priya Noah Isabella Raj Sofia Liam Hana Aarav Zoe Lucas Mia Mateo Anika Ethan Elena Ian Riya Michael Sara Benjamin Taylor Oliver Emily David Grace Ryan".split(
      " ",
    );
  const last =
    "Johnson Chen Sharma Brooks Patel Wilson Kim Davis Garcia Rao Smith Miller Rodriguez Brown Nguyen Singh Carter Ahmed Ali Kapoor Morgan Lee Robinson Williams Park Anderson Ellis Young Harris Morris".split(
      " ",
    );
  const recent = [
    "Evelyn Carter",
    "James Wilson",
    "Ananya Rao",
    "Michael Chen",
    "Sophia Patel",
    "Noah Brooks",
  ];
  const counts = [
    [9, 11, 8, 13, 10, 15, 12, 10, 16, 12, 21, 17, 23, 19],
    [5, 7, 5, 8, 7, 5, 9, 6, 8, 5, 11, 8, 13, 11],
    [3, 2, 5, 3, 5, 2, 4, 2, 4, 3, 6, 4, 7, 4],
  ];
  for (let ago = 59; ago >= 0; ago--) {
    const i = 13 - ago,
      dist = i < 0 ? [rand(3, 13), rand(2, 8), rand(1, 5)] : counts.map((c) => c[i]);
    const bands = dist.flatMap((n, b) => Array(n).fill(b));
    const swap = (a, b) => {
      [bands[a], bands[b]] = [bands[b], bands[a]];
    };
    for (let j = bands.length; j > 1; j--) {
      let a = bits(31);
      const k = (j & (j - 1)) === 0 ? Math.floor((j * a) / 2 ** 31) : a % j;
      swap(j - 1, k);
    }
    if (!ago) [2, 1, 0, 2, 0, 1].forEach((b, j) => swap(bands.indexOf(b), bands.length - j - 1));
    bands.forEach((b, j) => {
      const k = bands.length - j - 1,
        n = people.length,
        agoDate = Date.parse(today) - ago * ms;
      const at = agoDate + ((j + 1) / (bands.length + 1)) * (ago ? 66000000 : opened - agoDate);
      const age = rand(4, 9) * 10;
      const person = {
        id: n + 1,
        name:
          !ago && k < 6
            ? recent[k]
            : first[n % first.length] + " " + last[(Math.floor(n / first.length) + 7 * n) % last.length],
        age_group: "[" + age + "-" + (age + 10) + ")",
        gender: (!ago && k < 6 ? k : n) % 2 ? "Male" : "Female",
        patient_code: "P" + (1001 + n),
        created_at: iso(at),
      };
      people.push(person);
      const p = assess(
        person,
        {
          days: rand(2, 12),
          inpatient: b === 0 ? rand(0, 4) : b === 1 ? rand(6, 10) : rand(13, 17),
          emergency: rand(0, 4),
          outpatient: rand(0, 6),
          medications: rand(8, 27),
          diagnoses: rand(5, 10),
          labs: rand(20, 81),
          a1c: bits(1) ? ">7" : "None",
          glucose: bits(1) ? "Norm" : "None",
          insulin: b ? "Steady" : "No",
          change: b ? "Ch" : "No",
          diabetesMed: "Yes",
          discharge: date(at),
          urgent: false,
        },
        at,
      );
      let pending = ago < 7 && rand(0, 7) === 0;
      if (!ago && k < 6) pending = [0, 1, 4].includes(k);
      if (!pending) {
        p.disposition = b === 2 ? "FURTHER_ASSESSMENT" : "DISCHARGE_APPROVED";
        p.reviews.push({
          disposition: p.disposition,
          notes: "Simulated review. Care team discussed follow-up arrangements.",
          display_name: users[0].display_name,
          created_at: p.created_at,
        });
        for (const t of p.tasks) t.status = "COMPLETED";
        if (ago < 5 && bits(1))
          Object.assign(p.tasks.at(-1), {
            owner_id: 2,
            display_name: users[1].display_name,
            status: "APPROVED",
            due_at: date(opened + rand(-1, 7) * ms),
          });
      }
      if (ago >= 30) {
        p.early_readmission = rand(0, 9) === 0;
        p.observed_at = date(at + ms * (p.early_readmission ? 14 : 30));
      }
    });
  }
  log("SYNTHETIC_SEED", 0);
}
seed();
const active = (t) => ["PENDING", "APPROVED"].includes(t.status);
const counts = () => ({
  open: assessments.reduce((n, p) => n + p.tasks.filter(active).length, 0),
  pending: assessments.filter((p) => !p.disposition).length,
});
const inRange = (p, q) => p.created_at.slice(0, 10) >= q.from && p.created_at.slice(0, 10) <= q.to;
function analytics(q) {
  const daily = new Map(),
    regs = new Map();
  for (const p of assessments.filter((p) => inRange(p, q))) {
    const day_key = p.created_at.slice(0, 10);
    const r = daily.get(day_key) || {
      day_key,
      total: 0,
      low_count: 0,
      medium_count: 0,
      high_count: 0,
      pending: 0,
      open: 0,
      yes_count: 0,
      readmissions: 0,
      observations: 0,
    };
    r.total++;
    r[p.risk.toLowerCase() + "_count"]++;
    r.pending += Number(!p.disposition);
    r.open += p.tasks.filter(active).length;
    r.yes_count += Number(p.label === "YES");
    r.observations += Number(!!p.observed_at);
    r.readmissions += Number(!!p.early_readmission);
    daily.set(day_key, r);
  }
  const relevant = people.filter((p) => p.created_at.slice(0, 10) <= q.to);
  for (const p of relevant) {
    const d = p.created_at.slice(0, 10);
    regs.set(d, (regs.get(d) || 0) + 1);
  }
  const series = Array.from(daily.values());
  return {
    ...counts(),
    series,
    patients: relevant.length,
    registrations: Array.from(regs, ([day_key, total]) => ({ day_key, total })),
    tasks: series.map((r) => ({ day_key: r.day_key, total: r.open })),
  };
}
function read(path, q) {
  const [resource, id] = path.split("/");
  const size = Number(q.size) || 12,
    page = Number(q.page) || 0;
  const list = (rows) => ({
    page,
    size,
    total: rows.length,
    items: rows.slice(page * size, (page + 1) * size),
  });
  const term = (q.q || "").toLowerCase().trim();
  const matches = (p) => [p.name, p.patient_code].some((v) => v.toLowerCase().includes(term));
  switch (resource) {
    case "counts":
      return counts();
    case "owners":
      return users.filter((u) => u.user_role !== "ADMIN");
    case "analytics":
      return analytics(q);
    case "audit":
      return list(audit);
    case "patients": {
      if (!id) return list(people.filter(matches).reverse());
      const p = people[id - 1];
      check(p, "Patient unavailable in this tab.");
      return {
        patient: { ...p, code: p.patient_code, age: p.age_group },
        history: assessments.filter((r) => r.patient_id === p.id).reverse(),
      };
    }
    case "predictions":
      if (id) {
        check(assessments[id - 1], "Assessment unavailable in this tab.");
        return withGuide(assessments[id - 1]);
      }
      return list(
        assessments
          .filter(
            (p) =>
              matches(p) &&
              (!q.risk || p.risk === q.risk) &&
              (!q.review || !!p.disposition === (q.review === "REVIEWED")),
          )
          .reverse(),
      );
    case "priorities":
      return assessments
        .filter((p) => !p.disposition)
        .sort((a, b) => b.probability - a.probability)
        .slice(0, 5);
    case "tasks": {
      const status = q.status ?? "OPEN";
      const tasks = assessments.filter(matches).flatMap((p) =>
        p.tasks
          .filter(
            (t) =>
              (!q.rule || q.rule === t.rule_code) &&
              (status === "OPEN" ? active(t) : !status || status === t.status),
          )
          .map((t) => ({
            ...t,
            name: p.name,
            patient_code: p.patient_code,
            patient_id: p.patient_id,
          })),
      );
      return list(
        tasks.sort((a, b) => (a.due_at || "9999").localeCompare(b.due_at || "9999") || b.id - a.id),
      );
    }
    default:
      throw Error("Unknown view.");
  }
}
function write(path, data, at) {
  const [resource, id, operation] = path.split("/");
  const doctor = me.user_role === "DOCTOR";
  check(me.user_role !== "ADMIN", "Switch to a care team role.");
  if (resource === "patients") {
    const code = data.code.toUpperCase(),
      name = data.name.trim();
    check(/^[A-Z0-9][A-Z0-9-]{1,23}$/.test(code) && name, "Enter a valid name and patient ID.");
    check(
      !people.some((p) => p.patient_code === code && p.id !== Number(id)),
      "That patient ID already exists.",
    );
    const person = id ? people[id - 1] : { id: people.length + 1, created_at: iso(at) };
    Object.assign(person, { patient_code: code, name, age_group: data.age, gender: data.gender });
    if (id) {
      for (const p of assessments)
        if (p.patient_id === person.id) Object.assign(p, { name, patient_code: code });
    } else people.push(person);
    log(id ? "PATIENT_UPDATED" : "PATIENT_CREATED", person.id, at);
    return { ...person, code, age: data.age };
  }
  if (resource === "assessments") {
    const p = assess(people[data.patientId - 1], data, at);
    log("PREDICTION_CREATED", p.id, at);
    return withGuide(p);
  }
  if (resource === "tasks") {
    const task = assessments.flatMap((p) => p.tasks).find((t) => t.id === Number(id));
    check(active(task), "Task is closed.");
    if (data.status === "COMPLETED") check(task.status === "APPROVED", "Clinician approval required.");
    else check(doctor, "Only a doctor may approve, dismiss or assign tasks.");
    if (data.status) task.status = data.status;
    else {
      check(!data.dueAt || data.dueAt >= date(at), "Choose today or a future due date.");
      const owner = users.find((u) => u.id === data.ownerId);
      Object.assign(task, { owner_id: owner.id, display_name: owner.display_name, due_at: data.dueAt });
    }
    log("TASK_" + (data.status || "SCHEDULED"), task.id, at);
    return;
  }
  const p = assessments[id - 1];
  if (operation === "reviews") {
    check(doctor && data.notes.trim(), "Enter review notes as a doctor.");
    p.reviews.unshift({ ...data, created_at: iso(at), display_name: me.display_name });
    p.disposition = data.disposition;
    log("REVIEW_" + p.disposition, p.id, at);
    return;
  }
  if (operation === "outcomes") {
    const diff = (Date.parse(data.observedAt) - Date.parse(p.discharged_at)) / ms;
    check(
      !p.observed_at &&
        data.observedAt <= date(at) &&
        diff >= 0 &&
        (data.earlyReadmission ? diff < 30 : diff >= 30),
      "Use a return within 30 days or confirm a negative outcome after 30 days of observation.",
    );
    p.observed_at = data.observedAt;
    p.early_readmission = data.earlyReadmission;
    log("OUTCOME_RECORDED", p.id, at);
    return;
  }
  throw Error("Unknown action.");
}
// Store only user-created demo events for the life of this tab, never on a server.

const key = "caresync-login-v2";
const accounts = new Map();
async function verifier(password, salt) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const hash = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations: 600000 },
    key,
    256,
  );
  return Array.from(new Uint8Array(hash)).join("-");
}
function addAccount(a) {
  const profile = {
    ...users[a.role === "DOCTOR" ? 0 : 1],
    id: users.length + 1,
    display_name: a.fullName,
    username: a.username,
  };
  users.push(profile);
  accounts.set(a.username, { ...a, id: profile.id });
}
async function signup({ username, password, role, fullName }) {
  check(
    /^[a-z0-9_]{4,30}$/.test(username) &&
      !["admin", "staff", "doctor", "nivas"].includes(username) &&
      !accounts.has(username),
    "Choose a different username.",
  );
  check(
    ["STAFF", "DOCTOR"].includes(role) &&
      fullName.length >= 2 &&
      /^[\p{L}][\p{L} .’'-]*$/u.test(fullName),
    "Check the name and role.",
  );
  check(
    password.trim() && password.length >= 12 && new TextEncoder().encode(password).length <= 72,
    "Use 12 characters or more, up to 72 bytes.",
  );
  const salt = crypto.randomUUID();
  const hash = await verifier(password, salt);
  check(!accounts.has(username), "Choose a different username.");
  addAccount({ username, role, fullName, salt, hash });
  persist();
  return { pending: false };
}

try {
  const saved = JSON.parse(sessionStorage.getItem(key));
  if (saved?.day === today) {
    for (const a of saved.accounts || []) addAccount(a);
    for (const a of saved.actions) {
      me = users[a.role - 1];
      write(a.path, a.data, a.at);
      actions.push(a);
    }
    me = users[saved.role - 1] || null;
  }
} catch {
  /* In-memory demo still works when storage is unavailable. */
}
function persist() {
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({ day: today, accounts: [...accounts.values()], actions, role: me?.id || 0 }),
    );
  } catch {}
}
export async function api(endpoint, method = "GET", data) {
  const [path, search] = endpoint.split("?"),
    q = Object.fromEntries(new URLSearchParams(search));
  if (path === "csrf") return { demo: true, portable: true, authenticated: !!me };
  if (path === "auth/signup") return signup(data);
  if (path === "auth/login") {
    const a = accounts.get(data.get("username"));
    check(
      a && (await verifier(data.get("password"), a.salt)) === a.hash,
      "Incorrect username or password.",
    );
    me = users[a.id - 1];
    log("DEMO_LOGIN", me.id, Date.now());
    persist();
    return;
  }
  if (path === "auth/demo") {
    me = users.find((u) => u.user_role === q.role);
    log("DEMO_LOGIN", me.id, Date.now());
    persist();
    return;
  }
  if (path === "auth/logout") {
    me = null;
    persist();
    return;
  }
  if (path === "auth/me") return me;
  if (method === "GET") return read(path, q);
  const at = Date.now(),
    result = write(path, data, at);
  actions.push({ role: me.id, path, data, at });
  persist();
  return result;
}
export function exportCsv(search) {
  check(me.user_role !== "STAFF", "Export requires a doctor or admin role.");
  const q = Object.fromEntries(new URLSearchParams(search));
  const rows = assessments
    .filter((p) => inRange(p, q))
    .reverse()
    .map((p) =>
      [
        p.id,
        p.created_at,
        p.probability,
        p.risk,
        p.label,
        p.model_version,
        p.threshold_value,
        p.disposition || "PENDING",
      ].join(","),
    );
  log("RISK_EXPORT", 0, Date.now());
  return ["assessment_id,assessed_utc,probability,risk,label,model,threshold,disposition", ...rows].join(
    "\r\n",
  );
}
