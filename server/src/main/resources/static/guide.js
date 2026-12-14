import { $, button, dateKey, esc, fmt, icon, modal, pct, state } from "./ui.js";
import { topicFor } from "./questions.js";

const topics = {
  next: ["Next steps", "clipboard-check"],
  meds: ["Medicines", "notebook-pen"],
  glucose: ["Glucose", "droplet"],
  follow: ["Follow-up", "calendar-check"],
  a1c: ["HbA1c", "flask-conical"],
  food: ["Meals", "heart"],
  movement: ["Activity", "activity"],
  feet: ["Foot care", "shield-check"],
  sick: ["Sick days", "heart-pulse"],
  urgent: ["Warning signs", "shield-alert"],
  risk: ["Risk score", "chart-no-axes-combined"],
};
const sources = {
  food: ["CDC · Healthy eating", "https://www.cdc.gov/diabetes/healthy-eating/index.html"],
  feet: [
    "CDC · Foot care",
    "https://www.cdc.gov/diabetes/diabetes-complications/diabetes-and-your-feet.html",
  ],
  sick: ["CDC · Sick days", "https://www.cdc.gov/diabetes/living-with/managing-sick-days.html"],
  diabetes: [
    "NIDDK · Managing diabetes",
    "https://www.niddk.nih.gov/health-information/diabetes/overview/managing-diabetes",
  ],
};
const sourceLink = ([label, url]) =>
  `<a href="${url}" class="link" rel="noopener noreferrer" target="_blank">${label} ${icon("external-link", 13)}</a>`;
const lookup = (p, id) => p.guide.find((g) => g.id === id);
const printable = () => button("handout", "Take-home guide", "book-open");
const ask = () => button("ask", "Ask CareSync", "send", "btn primary");

function details(p, g) {
  let text = g.instruction;
  if (g.id === "risk")
    text = `${pct(p.probability)} is the model’s estimate of a recorded hospital return in fewer than 30 days. The model can be wrong. ${text}`;
  if (g.id === "follow") {
    const t = p.tasks.find(
      (t) => t.rule_code === "FOLLOW_UP" && t.due_at && ["APPROVED", "PENDING"].includes(t.status),
    );
    if (t)
      text += ` The team’s follow-up task ${t.due_at < dateKey() ? "was" : "is"} due ${fmt(t.due_at)}. Confirm your actual appointment with the clinic.`;
  }
  return text;
}
function step(p, g) {
  return `<article class="care-step ${g.id === "urgent" ? "warning" : ""}"><h3>${icon(topics[g.id][1], 17)}${esc(g.title)}</h3><p>${esc(details(p, g))}</p></article>`;
}
export function patientGuide(p) {
  const key = p.glucose === ">300" || p.glucose === ">200" ? "glucose" : "follow";
  return `<section class="panel care-guide" aria-label="Patient guide">
  <div class="care-heading"><div><span class="care-symbol">${icon("heart-handshake", 23)}</span><div><h2>Patient guide</h2><small>Next steps for ${esc(p.name)} to discuss with the care team</small></div></div>
  <div class="buttons">${printable()}${ask()}</div></div>
  <div class="care-steps">${["next", "meds", key].map((id) => step(p, lookup(p, id))).join("")}</div></section>`;
}

export function openGuide() {
  const p = state.result;
  modal(
    "Take-home guide",
    `<div class="modal-body" id="handout">
    <div><h2>${esc(p.name)} · Diabetes care guide</h2>
    <small>CareSync · Assessment ${fmt(p.created_at)} · Fictional example</small></div>
    <p>Use these questions to review your plan with a clinician. Follow the care team’s written instructions. Never change medicines based on this guide.</p>
    ${["urgent", "next", "meds", "glucose", "follow", "a1c", "food", "movement", "feet", "sick", "risk"].map((id) => step(p, lookup(p, id))).join("")}
    <div class="references"><h3>Learn more</h3>${Object.values(sources).map(sourceLink).join("")}</div>
  </div><div class="modal-foot">${button("ask", "Ask CareSync", "send")}${button("print-guide", "Print / Save PDF", "file-down", "btn primary")}</div>`,
    true,
  );
}

function note(title, body, warning = false, source = null) {
  return `<div class="reply ${warning ? "warning" : ""}"><h3>${icon(warning ? "shield-alert" : "heart-handshake", 18)}${esc(title)}</h3><p>${esc(body)}</p>${source ? sourceLink(source) : ""}</div>`;
}
export function openAssistant() {
  const p = state.result;
  const prompts = [
    "food",
    "glucose",
    "meds",
    "follow",
    "movement",
    "urgent",
    "risk",
    "feet",
    "sick",
    "a1c",
    "next",
  ];
  modal(
    "Ask CareSync",
    `<div class="modal-body assistant">
    <div class="care-heading"><div><span class="care-symbol">${icon("user-round", 21)}</span><div><h3>${esc(p.name)}</h3><small>Assessment · ${fmt(p.created_at)}</small></div></div>${button("handout", "Full guide", "book-open", "link")}</div>
    <div id="conversation" role="log" aria-label="Patient questions" aria-live="polite" tabindex="0">
    ${note("Where to start", lookup(p, "next").instruction)}</div>
    <div class="topics" aria-label="Suggested questions">${prompts.map((id) => `<button type="button" data-do="ask-topic" data-id="${id}" title="${esc(lookup(p, id).question)}">${topics[id][0]}</button>`).join("")}</div>
    <form id="ask-care" autocomplete="off">
    <input type="text" name="question" aria-label="Ask a question" placeholder="What can I eat?" required pattern=".*\\S.*" maxlength="320" autocomplete="off">
    <button type="submit" class="btn primary" aria-label="Send question">${icon("send", 18)}</button></form>
    <small>Questions are matched locally to educational guidance. Use fictional details only. For an emergency, call local emergency services now.</small>
  </div>`,
    true,
  );
}
function reply(p, id) {
  const urgent = lookup(p, "urgent").instruction;
  switch (id) {
    case "dose":
      return note(
        "Check with the prescribing team",
        "I can’t choose a dose, prescribe medicine or advise a change. Contact your prescriber or pharmacist for individual instructions, including missed doses. If you may have taken too much, contact local poison control or emergency services immediately.",
        true,
      );
    case "symptoms":
      return note(
        "Get medical guidance now",
        "I can’t assess symptoms or a current reading. Follow your personal action plan and contact a clinician promptly. " +
          urgent,
        true,
      );
    case "manage":
      return note(
        "Managing diabetes",
        "There is no single solution for everyone. Ask your team to set a realistic goal for meals, activity or monitoring and agree on how to review it. " +
          lookup(p, "glucose").instruction,
        false,
        sources.diabetes,
      );
    case "clinical":
      return note(
        "A clinician needs to assess this",
        "This guide cannot diagnose a condition or decide whether it is safe to leave hospital. Speak with your care team directly. " +
          urgent,
        true,
      );
  }
  const g = lookup(p, id);
  if (!g)
    return note(
      "I couldn’t match that question",
      "Try a topic below or ask one short question about meals, activity, medicines, glucose or follow-up. Contact a clinician about specific health concerns.",
    );
  return note(
    g.title,
    details(p, g),
    id === "urgent",
    sources[id] || (["meds", "a1c", "movement", "glucose"].includes(id) ? sources.diabetes : null),
  );
}
export function answer(question, topic) {
  const p = state.result,
    log = $("#conversation");
  const q = topic ? lookup(p, topic).question : question.trim();
  if (!q) return;
  const pair = document.createElement("div");
  pair.className = "exchange";
  pair.innerHTML = `<div class="question">${esc(q)}</div>${reply(p, topic || topicFor(q))}`;
  log.append(pair);
  log.scrollTop = log.scrollHeight;
  if (!topic) {
    $("#ask-care").reset();
    $("#ask-care input").focus();
  }
}
