import { patientGuide } from "./guide.js";
import {
  state,
  esc,
  icon,
  api,
  button,
  newAssessment,
  words,
  pct,
  person,
  badge,
  time,
  fmt,
  age,
  link,
  heading,
  back,
  options,
  table,
  row,
  pager,
  team,
  doctor,
  getPage,
  dateKey,
  riskColor,
  empty,
} from "./ui.js";
import { dashboard } from "./charts.js";

const desc = {
  patients: ["Patients", "Register and manage fictional patients."],
  assessments: [
    "Assessments",
    "Open an assessment for its patient guide, risk estimate and clinical review.",
  ],
  tasks: ["Action plans", "Track review tasks and clinician approvals."],
  follow: ["Follow-ups", "Coordinate follow-up dates and ownership."],
  audit: ["Audit log", "Recorded activity in this workspace. Times are in UTC."],
};
function filters(view) {
  const { q = "", status = "OPEN", risk = "", review = "" } = state.filter;
  return `<form class="toolbar" id="filters"><label class="search">${icon("search", 17)}<input name="q" value="${esc(q)}" placeholder="Search by name or ID" aria-label="Patient search" maxlength="80"></label>${
    view === "assessments"
      ? `<select aria-label="Risk level" name="risk">${options(
          [
            ["", "All risk levels"],
            ["HIGH", "High"],
            ["MEDIUM", "Medium"],
            ["LOW", "Low"],
          ],
          risk,
        )}</select><select aria-label="Review status" name="review">${options(
          [
            ["", "All reviews"],
            ["PENDING", "Pending"],
            ["REVIEWED", "Reviewed"],
          ],
          review,
        )}</select>`
      : ""
  }
 ${
   ["tasks", "follow"].includes(view)
     ? `<select name="status" aria-label="Task status">${options(
         [
           ["OPEN", "Open tasks"],
           ["PENDING", "Pending"],
           ["APPROVED", "Approved"],
           ["COMPLETED", "Completed"],
           ["DISMISSED", "Dismissed"],
           ["", "All tasks"],
         ],
         status,
       )}</select>`
     : ""
 }
 <button class="btn small">Search</button></form>`;
}
const meter = (p) =>
  `<div class="meter"><span>${pct(p.probability)}</span><i><i style="width:${pct(p.probability)};background:${riskColor[p.risk]}"></i></i></div>`;
function assessments(d) {
  return table(
    ["Patient", "Assessment date", "Probability", "Risk level", "Clinical review"],
    d.items.map((p) =>
      row("assessment/" + p.id, [
        person(p),
        fmt(p.created_at),
        meter(p),
        badge(p.risk),
        p.disposition
          ? `<span class="reviewed">${icon("circle-check", 15)}Reviewed</span>`
          : `<span class="waiting">${icon("clock-3", 15)}Pending</span>`,
      ]),
    ),
    "assessments",
  );
}
const due = (v) => (v ? `<span class="${v < dateKey() ? "late" : ""}">${fmt(v)}</span>` : "Unscheduled");
const tasks = (d) =>
  table(
    ["Patient", "Task", "Owner", "Due date", "Status"],
    d.items.map((t) =>
      row("assessment/" + t.prediction_id, [
        person(t),
        esc(t.title),
        esc(t.display_name),
        due(t.due_at),
        badge(t.status),
      ]),
    ),
    "tasks",
  );
const patients = (d) =>
  table(
    ["Patient", "Age group", "Gender", "Last assessment", "Latest risk"],
    d.items.map((p) =>
      row("patient/" + p.id, [person(p), age(p.age_group), p.gender, fmt(p.assessed_at), badge(p.risk)]),
    ),
    "patients",
  );
const audit = (d) =>
  table(
    ["Date & time", "User", "Event", "Record ID"],
    d.items.map((a) =>
      row("", [time(a.created_at), esc(a.display_name), esc(words(a.event_action)), "#" + a.target_id]),
    ),
    "",
    false,
  );

async function list(view) {
  const resource = view === "follow" ? "tasks" : view;
  const data = await getPage(resource, {
    ...state.filter,
    ...(view === "follow" ? { rule: "FOLLOW_UP" } : {}),
  });
  const action =
    team() && view === "patients"
      ? button("register", "Add patient", "user-round-plus", "btn primary")
      : view === "assessments"
        ? newAssessment()
        : "";
  return (
    heading(...desc[view], action) +
    `<section class="panel list">${view === "audit" ? "" : filters(view)}${{ patients, assessments, tasks, audit }[resource](data)}${pager(data)}</section>`
  );
}
async function patient(id) {
  const { patient: p, history } = await api("patients/" + id);
  state.patient = p;
  return (
    back("patients", "Patients") +
    heading(
      p.name,
      `${p.code} · ${age(p.age)} years · ${p.gender}`,
      (team() ? button("edit", "Edit patient", "pencil") : "") + newAssessment(id),
    ) +
    `<div class="panel list"><div class="panel-head"><h2>Encounter history</h2></div>${
      history.length
        ? table(
            [
              "Discharge",
              "Length of stay",
              "Prior inpatient",
              "Readmission",
              "Risk level",
              "Assessment",
            ],
            history.map((h) =>
              row(h.prediction_id ? "assessment/" + h.prediction_id : "", [
                fmt(h.discharged_at),
                h.time_in_hospital + " days",
                h.number_inpatient,
                h.label || "—",
                badge(h.risk),
                h.prediction_id
                  ? link("assessment/" + h.prediction_id, pct(h.probability))
                  : team()
                    ? button("predict", "Predict", "activity", "btn small", h.id)
                    : "Pending",
              ]),
            ),
            "history",
            false,
          )
        : empty("No encounters yet", "Start a new assessment to record the first encounter.")
    }</div>`
  );
}
function task(t) {
  const open = ["PENDING", "APPROVED"].includes(t.status);
  const control = (a, l, ic, c = "") => button(a, l, ic, "btn small " + c, t.id);
  return `<article class="task"><div class="task-title"><h3>${esc(t.title)}</h3>${badge(t.status)}</div>
 <p>${esc(t.reason)}</p>
 <div class="task-info">${icon("user-round", 15)}${esc(t.display_name)} ${icon("calendar-days", 15)}${due(t.due_at)}</div>
 ${team() && open ? `<div class="buttons">${doctor() && t.status === "PENDING" ? control("approve", "Approve", "check", "soft") : ""}${t.status === "APPROVED" ? control("complete", "Complete", "circle-check", "soft") : ""}${doctor() ? control("schedule", "Assign & schedule", "calendar-clock") + control("dismiss", "Dismiss", "x", "plain") : ""}</div>` : ""}</article>`;
}
async function assessment(id) {
  const p = await api("predictions/" + id);
  if (state.route === "assessment" && state.id === id) state.result = p;
  const observed = p.observed_at;
  return (
    back("assessments", "Assessments") +
    heading(
      p.name,
      `${p.patient_code} · ${age(p.age_group)} years · ${p.gender} · ${time(p.created_at)} UTC`,
      `<a href="#patient/${p.patient_id}" class="btn">${icon("user-round", 17)}Patient profile</a>`,
    ) +
    `<section class="panel result-summary">
 <div><small>Early readmission probability</small><div class="score">${pct(p.probability)} ${badge(p.risk, words(p.risk) + " risk")}</div></div>
 <div><small>Predicted return in &lt;30 days</small><h2>${p.label}</h2><small>Demo threshold ${pct(p.threshold_value)}</small></div>
 <div><small>Logistic regression · ${esc(p.model_version)}</small><h3>${p.mode === "TRAINED" ? "Trained model" : "Mock fixture"} · Academic demo</h3>${button("help", "Model limits", "circle-help", "link")}</div></section>
 <div class="notice">${icon("shield-alert", 18)}<span>For learning with fictional data only. A score cannot determine treatment or admission. Seek immediate clinical assessment for urgent symptoms.</span></div>
 ${patientGuide(p)}
 <section class="columns"><div class="panel"><div class="panel-head"><h2>Action plan</h2><small>${p.tasks.filter((t) => t.status === "COMPLETED").length} of ${p.tasks.length} completed</small></div>${p.tasks.map(task).join("")}</div>
 <aside class="stack"><div class="panel detail"><h2>Clinical review</h2>${p.reviews.length ? p.reviews.map((r) => `<div class="record"><h3>${words(r.disposition)}</h3><p>${esc(r.notes)}</p><small>${esc(r.display_name)} · ${time(r.created_at)} UTC</small></div>`).join("") : "<p>Pending clinician decision</p>"}
 ${doctor() ? button("review", p.reviews.length ? "Add review" : "Record review", "clipboard-pen", "btn primary") : "<small>Only doctors can record a decision.</small>"}</div>
 <div class="panel detail"><h2>Observed outcome</h2>${observed ? `<p>${p.early_readmission ? "Early readmission observed" : "No early return recorded"} · ${fmt(observed)}</p>` : `<p>No observation recorded.</p>${team() ? button("outcome", "Record outcome", "calendar-check") : ""}`}</div>
 <div class="panel detail"><h2>Encounter details</h2><dl>${Object.entries({
   "Discharge date": fmt(p.discharged_at),
   "Length of stay": p.time_in_hospital + " days",
   "Prior inpatient": p.number_inpatient,
   "Emergency visits": p.number_emergency,
   "Outpatient visits": p.number_outpatient,
   Medications: p.num_medications,
   Diagnoses: p.number_diagnoses,
   "Lab procedures": p.num_lab_procedures,
   HbA1c: p.a1c,
   Glucose: p.glucose,
   Insulin: p.insulin,
   "Medication change": p.med_change === "Ch" ? "Yes" : "No",
   "Diabetes medication": p.diabetes_med,
 })
   .map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`)
   .join("")}</dl></div></aside></section>`
  );
}
export async function page(view, id) {
  switch (view) {
    case "dashboard": {
      const [top, recent] = await Promise.all([dashboard(), api("predictions?size=6")]);
      return (
        top +
        `<section class="panel list"><div class="panel-head"><h2>Recent assessments</h2>${link("assessments", "View all")}</div>${assessments(recent)}</section>`
      );
    }
    case "reports":
      return dashboard(true);
    case "patient":
      return patient(id);
    case "assessment":
      return assessment(id);
    default:
      return list(view);
  }
}
