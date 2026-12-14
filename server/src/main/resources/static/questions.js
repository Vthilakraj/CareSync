// Retrieve a matching educational topic in the browser. No patient data enters this index.
const examples = {
  next: [
    "next steps instructions discharge plan",
    "home recovery leaving hospital",
    "manage daily routine tips advice improve lifestyle prevent",
  ],
  meds: [
    "medication medications medicine medicines meds pills tablets prescriptions refill pharmacy pharmacist",
    "insulin injections storage prescription schedule changes treatment",
    "metformin drug drugs dose",
  ],
  glucose: [
    "blood sugar levels glucose targets range",
    "test check monitor testing monitoring readings meter strips cgm finger log",
    "check sugars glucometer",
  ],
  follow: [
    "followup appointment visit clinic doctor nurse",
    "contact transport support costs insurance booking schedule phone return visit",
  ],
  a1c: ["hba1c a1c haemoglobin hemoglobin average lab report retest"],
  food: [
    "eat after discharge",
    "eat diet meals home",
    "eat eating diet nutrition healthy foods food meals dinner lunch breakfast snacks vegetables plate",
    "rice roti fruit sweets bread carbs protein carbohydrates portions dietitian drink water",
  ],
  movement: [
    "walk walking after discharge",
    "exercise after hospital",
    "activity activities active exercise exercising workout walking walk jogging sports fitness gym run yoga cycling",
  ],
  feet: [
    "feet foot care",
    "feet foot toes toe socks shoes cuts blisters sores wounds wound ulcers footwear",
  ],
  sick: ["sick illness sickday fever infection unwell flu cold vomiting diarrhea nausea dehydration"],
  urgent: ["urgent emergency emergencies warning signs symptoms danger dangerous flags ambulance"],
  risk: [
    "risk score percent probability prediction model estimate threshold",
    "predicted readmission chances return hospital thirty 30 days",
  ],
};
function terms(s) {
  return new Set(
    s
      .toLowerCase()
      .replace(/a\s*1\s*c/g, "a1c")
      .match(/[a-z0-9]+/g) || [],
  );
}
const documents = Object.entries(examples).flatMap(([id, lines]) =>
  lines.map((line) => ({ id, tokens: terms(line) })),
);
const counts = new Map();
for (const { tokens } of documents)
  for (const word of tokens) counts.set(word, (counts.get(word) || 0) + 1);
function vector(tokens) {
  const weights = new Map();
  let sum = 0;
  for (const word of tokens)
    if (counts.has(word)) {
      const w = 1 + Math.log(documents.length / counts.get(word));
      weights.set(word, w);
      sum += w * w;
    }
  for (const [k, w] of weights) weights.set(k, w / Math.sqrt(sum));
  return weights;
}
const index = documents.map(({ id, tokens }) => ({ id, weights: vector(tokens) }));

export function topicFor(question) {
  const q = question
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  // Route urgent language before topical similarity. This cannot triage symptoms.
  if (
    /\b(chest (pain|pressure|tightness|hurts)|pain in (my |the )?chest|breathless|breathing (difficulty|problem|problems)|struggling to breathe|((cant|cannot|can not|hard to|unable to) (breathe|wake|swallow|keep (fluids|water|liquids) down))|short(ness)? of breath|trouble breathing|difficulty breathing|unconscious|faint(ed|ing)?|pass(ed|ing)? out|confused|confusion|seizures?|overdose|too much insulin|weakness on one side|slurred speech|emergency|emergencies|urgent|ketones|ketoacidosis|dka|severe|stroke|unresponsive)\b/.test(
      q,
    )
  )
    return "urgent";
  if (
    /\b(dose|dosage|doses|how much|how many units|units|mg|double|increase|decrease|adjust|skip|stop|missed|restart|start|change|prescribe|take|inject|reduce)\b/.test(
      q,
    ) &&
    /\b(medicine|medicines|meds?|drug|drugs|pills?|tablets?|insulin|injection|metformin|dose|dosage|doses|units|mg|medications?|prescribe)\b/.test(
      q,
    )
  )
    return "dose";
  if (
    /\b(hypoglyca?emia|hyperglyca?emia|shaky|dizzy|sweating|symptoms|vomiting|vomit|high sugar|low sugar)\b/.test(
      q,
    ) ||
    (/\b(sugars?|glucose|reading|mg dl)\b/.test(q) &&
      /\b(high|low|spike|drop|dropped|falling|rising|\d{2,})\b/.test(q))
  )
    return "symptoms";
  if (/\b(cure|cured|solve|reverse|reversal|heal|fix)\b/.test(q)) return "manage";
  if (
    /\b(diagnose|diagnosis|diagnosed|admit|discharge me|do i have|am i diabetic|will i die|safe to go home)\b/.test(
      q,
    )
  )
    return "clinical";
  if (/\b(warning signs|red flags|when (do|should) i (call|get help))\b/.test(q)) return "urgent";
  if (/\b(follow up|followup)\b/.test(q)) return "follow";
  if (/\b(next steps?|do next|what now)\b/.test(q)) return "next";
  if (/\b(a1c|hba1c|a 1 c)\b/.test(q)) return "a1c";
  if (/\b(risk|score|prediction|probability)\b/.test(q)) return "risk";
  if (/\b(blood sugar|glucose)\b/.test(q) && /\b(check|measure|monitor|test|track)\b/.test(q))
    return "glucose";
  if (/\b(manage|help with|control|lower|improve) (my )?diabetes\b/.test(q)) return "manage";
  const query = vector(terms(q));
  let best = 0,
    match = null;
  for (const { id, weights } of index) {
    let score = 0;
    for (const [word, w] of query) score += w * (weights.get(word) || 0);
    if (score > best) {
      best = score;
      match = id;
    }
  }
  return best >= 0.2 ? match : null;
}
