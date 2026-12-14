import {
  $,
  api,
  state,
  modal,
  button,
  esc,
  words,
  options,
  person,
  icon,
  age,
  post,
  close,
  toast,
  nav,
  dateKey,
  errorHtml,
  empty,
  pct,
} from "./ui.js";
const field = (label, key, type = "text", attrs = "", v = "") =>
  `<label>${label}<input type="${type}" name="${key}" ${attrs} value="${esc(v)}"></label>`;
const select = (label, name, list, value = "") =>
  `<label>${label}<select name="${name}" required>${options([["", "Select…"], ...list], value)}</select></label>`;
const integer = (label, k, lo, hi) =>
  field(label, k, "number", `min="${lo}" max="${hi}" required placeholder="${lo}–${hi}"`);
function form(kind, content, submit) {
  return `<form data-form="${kind}"><div class="modal-body">${content}${errorHtml}</div><div class="modal-foot">${button("close", "Cancel")}<button class="btn primary" type="submit">${submit}</button></div></form>`;
}
const ageBands = Array.from({ length: 10 }, (_, i) => [
  `[${10 * i}-${10 * i + 10})`,
  `${i * 10}–${i * 10 + 9} years`,
]);
const yn = ["Yes", "No"];
export function patientForm(edit = false, next = false) {
  const p = edit ? state.patient : {};
  state.next = next;
  modal(
    edit ? "Edit patient" : "Add patient",
    form(
      edit ? "edit" : "register",
      `<p>Use fictional patient details only.</p><div class="fields">
 ${field("Patient ID", "code", "text", 'required minlength="2" maxlength="24" pattern="[a-zA-Z0-9][a-zA-Z0-9\\-]{1,23}" placeholder="P3001" autofocus', p.code)}
 ${field("Full name", "name", "text", 'required maxlength="80" placeholder="Fictional name"', p.name)}
 ${select("Age group", "age", ageBands, p.age)}${select("Recorded gender", "gender", ["Female", "Male"], p.gender)}</div>
 <small>Age and gender follow the historical dataset categories. Existing encounter records keep their original inputs.</small>`,
      edit ? "Save changes" : next ? "Save and continue" : "Save patient",
    ),
  );
}
let latest = 0;
export async function search(q, selecting = false) {
  const token = ++latest;
  const d = await api("patients?size=7&q=" + encodeURIComponent(q));
  if (token !== latest) return;
  const target = $(selecting ? "#matches" : "#suggestions");
  if (!target) return;
  target.hidden = false;
  target.innerHTML = d.items.length
    ? d.items
        .map(
          (p) =>
            `<button data-do="${selecting ? "new" : "patient"}" data-id="${p.id}">${person(p)}${icon("chevron-right", 16)}</button>`,
        )
        .join("")
    : empty("No patients found", "Try another name or ID.");
}
export async function choose(id) {
  if (!id) {
    modal(
      "New assessment",
      `<div class="modal-body"><p>Choose a patient or register a new one.</p><label class="search">${icon("search")}<input autofocus aria-label="Find patient" placeholder="Search patients by name or ID" id="lookup"></label><div class="matches" id="matches"></div></div><div class="modal-foot">${button("register-next", "Add patient", "user-round-plus", "btn primary")}</div>`,
    );
    return search("", true);
  }
  const { patient: p } = await api("patients/" + id);
  state.selected = p;
  modal(
    "New assessment",
    form(
      "assessment",
      `<div class="split">${person(p)}${button("new", "Change patient", "", "link")}</div>
 <div class="split section"><h3>Encounter</h3>${button("example", "Fill sample values", "flask-conical", "link")}</div>
 <div class="fields three">
 ${field("Discharge date", "discharge", "date", `required max="${dateKey()}"`, dateKey())}
 ${integer("Length of stay (days)", "days", 1, 14)}${integer("Medication count", "medications", 1, 81)}
 ${integer("Diagnoses", "diagnoses", 1, 16)}${integer("Lab procedures", "labs", 1, 132)}
 ${select("Insulin", "insulin", ["No", "Steady", "Up", "Down"])}</div>
 <h3>Visits in the preceding year</h3><div class="fields three">
 ${integer("Inpatient", "inpatient", 0, 21)}${integer("Emergency", "emergency", 0, 76)}${integer("Outpatient", "outpatient", 0, 42)}</div>
 <h3>Lab categories & medication</h3><div class="fields">
 ${select("HbA1c result", "a1c", [["None", "Not measured"], ["Norm", "Normal"], ">7", ">8"])}
 ${select("Serum glucose", "glucose", [["None", "Not measured"], ["Norm", "Normal"], ">200", ">300"])}
 ${select("Medication changed", "change", [
   ["Ch", "Yes"],
   ["No", "No"],
 ])}${select("Diabetes medication", "diabetesMed", yn)}</div>
 ${select("New urgent symptoms?", "urgent", ["No", "Yes"])}
 <div id="urgent" class="notice danger" hidden>Do not use this score to triage. Seek immediate clinical assessment under local protocol.</div>`,
      "Run assessment",
    ),
    true,
  );
}
export function example() {
  const f = $('[data-form="assessment"]');
  for (const [k, v] of Object.entries({
    days: 7,
    medications: 13,
    diagnoses: 5,
    labs: 36,
    inpatient: 3,
    emergency: 1,
    outpatient: 0,
    insulin: "Steady",
    a1c: ">7",
    glucose: "Norm",
    change: "No",
    diabetesMed: "Yes",
  }))
    f.elements[k].value = v;
}
export function urgent() {
  const danger = $("[name=urgent]").value === "Yes";
  $("#urgent").hidden = !danger;
  $("#modal [type=submit]").disabled = danger;
}
export async function planForm(kind, id) {
  const p = state.result;
  state.taskId = id;
  if (kind === "schedule") {
    let t = p.tasks.find((r) => r.id == id),
      owners = await api("owners");
    modal(
      "Assign & schedule",
      form(
        kind,
        `<h3>${esc(t.title)}</h3>${select(
          "Owner",
          "ownerId",
          owners.map((o) => [o.id, o.display_name]),
          t.owner_id,
        )}
      ${field("Due date (optional)", "dueAt", "date", 'min="' + dateKey() + '"', t.due_at)}`,
        "Save assignment",
      ),
    );
  }
  if (kind === "review")
    modal(
      "Clinical review",
      form(
        kind,
        `<p>Record your independent decision for ${esc(p.name)}.</p>
   ${select(
     "Disposition",
     "disposition",
     ["DISCHARGE_APPROVED", "FURTHER_ASSESSMENT", "ADMISSION_CONSIDERED", "OTHER"].map((s) => [
       s,
       words(s),
     ]),
   )}
   <label>Review notes<textarea required name="notes" rows="4" maxlength="1200" placeholder="Document the review using fictional details"></textarea></label>`,
        "Save review",
      ),
    );
  if (kind === "outcome")
    modal(
      "Record observed outcome",
      form(
        kind,
        `<p>Record a return within 30 days, or a completed 30-day observation period without an early return. This entry is final.</p>
   ${select("Early readmission", "earlyReadmission", yn)}${field("Readmission or observation date", "observedAt", "date", `required min="${p.discharged_at}" max="${dateKey()}"`)}`,
        "Save outcome",
      ),
    );
  if (kind === "dismiss")
    modal(
      "Dismiss task",
      form(
        kind,
        `<p>Dismiss “${esc(p.tasks.find((t) => t.id == id).title)}” from this plan? This action is final.</p>`,
        "Dismiss task",
      ),
    );
}
export async function save(kind, data) {
  let msg = "Saved",
    path = null;
  switch (kind) {
    case "register":
    case "edit": {
      const p =
        kind === "edit"
          ? await api("patients/" + state.patient.id, "PUT", data)
          : await post("patients", data);
      if (state.next) return choose(p.id);
      path = "patient/" + p.id;
      msg = "Patient saved";
      break;
    }
    case "assessment": {
      data.patientId = state.selected.id;
      data.urgent = data.urgent === "Yes";
      for (let k of ["days", "medications", "diagnoses", "labs", "inpatient", "emergency", "outpatient"])
        data[k] = Number(data[k]);
      const p = await post("assessments", data);
      path = "assessment/" + p.id;
      msg = "Assessment saved";
      break;
    }
    case "review":
      await post("predictions/" + state.result.id + "/reviews", data);
      msg = "Clinical review recorded";
      break;
    case "outcome":
      await post("encounters/" + state.result.encounter_id + "/outcomes", {
        ...data,
        earlyReadmission: data.earlyReadmission === "Yes",
      });
      msg = "Outcome recorded";
      break;
    case "schedule":
    case "dismiss":
      await api(
        "tasks/" + state.taskId,
        "PATCH",
        kind === "dismiss"
          ? { status: "DISMISSED" }
          : { ownerId: Number(data.ownerId), dueAt: data.dueAt || null, clearDue: !data.dueAt },
      );
      msg = "Action plan updated";
      break;
  }
  close();
  toast(msg);
  if (path) nav(path);
  else await state.refresh();
}
export function help() {
  const p = state.me.policy;
  modal(
    "About CareSync",
    `<div class="modal-body prose">
 <h3>Academic demonstration</h3><p>Use fictional records only. Start with New assessment, choose a patient, and enter the encounter details. A doctor reviews each suggested task and records a separate decision. Staff can complete approved tasks.</p>
 <h3>What the score means</h3><p>Logistic regression estimates a recorded inpatient return in fewer than 30 days for encounters involving diabetes. A score of ${pct(p.threshold)} or above displays YES. The medium and high bands start at ${pct(p.medium)} and ${pct(p.high)}. These are software settings.</p>
 <h3>Model limitations</h3><p>Trained on UCI dataset 296 from US hospitals in 1999–2008. Held-out AUROC was 0.641 on 14,890 encounters. At the 50% demo threshold, only 31 of 1,745 early returns were identified. The validation-selected 13% threshold had 37.4% recall on the test split.</p>
 <p>These results do not establish clinical safety. Do not rely on a score for care decisions or urgent symptoms. The dashboard uses synthetic cases enriched for elevated scores. Dates are in UTC.</p>
 <a class="link" href="https://doi.org/10.24432/C5230J" target="_blank" rel="noreferrer">UCI dataset and attribution ${icon("external-link", 15)}</a></div>`,
  );
}
