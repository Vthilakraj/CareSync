import { topicFor } from "../server/src/main/resources/static/questions.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { api, score, exportCsv, withGuide } from "./store.mjs";
import fixtures from "../model-artifacts/fixtures.json" with { type: "json" };
test("matches the held-out synthetic parity fixtures", () => {
  for (const { features, probability } of fixtures)
    assert.ok(Math.abs(score(features) - probability) < 1e-12);
  assert.throws(() => score({}));
});
test("same synthetic queue as the Java demo", async () => {
  assert.deepEqual(await api("counts"), { open: 161, pending: 34 });
  assert.equal((await api("patients")).total, 1043);
  assert.equal((await api("predictions/1043")).probability, 0.8035391330421289);
});
test("a fictional visit, approval, completion, review, outcome and report", async () => {
  await api("auth/demo?role=DOCTOR", "POST");
  assert.equal((await api("auth/me")).display_name, "Dr. Nivas Puli");
  const patient = await api("patients", "POST", {
    code: "TEST-1091",
    name: "Robin Test",
    age: "[60-70)",
    gender: "Female",
  });
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const fields = {
    patientId: patient.id,
    discharge: day(-34),
    days: 7,
    inpatient: 3,
    emergency: 1,
    outpatient: 0,
    medications: 13,
    diagnoses: 5,
    labs: 36,
    a1c: ">7",
    glucose: "Norm",
    insulin: "Steady",
    change: "No",
    diabetesMed: "Yes",
  };
  await assert.rejects(api("assessments", "POST", { ...fields, urgent: true }));
  const p = await api("assessments", "POST", { ...fields, urgent: false });
  assert.equal(p.probability.toFixed(6), "0.188574");
  const task = "tasks/" + p.tasks[0].id;
  await api(task, "PATCH", { status: "APPROVED" });
  await api("auth/demo?role=STAFF", "POST");
  await api(task, "PATCH", { status: "COMPLETED" });
  await assert.rejects(
    api("predictions/" + p.id + "/reviews", "POST", { disposition: "OTHER", notes: "Simulated review" }),
  );
  await api("auth/demo?role=DOCTOR", "POST");
  await api("predictions/" + p.id + "/reviews", "POST", {
    disposition: "OTHER",
    notes: "Simulated review",
  });
  await api("encounters/" + p.id + "/outcomes", "POST", { earlyReadmission: false, observedAt: day(0) });
  assert.match(exportCsv(new URLSearchParams({ from: day(-6), to: day(0) })), /OTHER/);
  assert.equal((await api("predictions/" + p.id)).tasks[0].status, "COMPLETED");
});
test("patient education follows the selected encounter and current clinician decision", async () => {
  const p = await api("predictions/1043");
  assert.equal(p.guide.length, 11);
  assert.equal(new Set(p.guide.map((t) => t.id)).size, 11);
  for (const item of p.guide) assert.equal(topicFor(item.question), item.id, item.question);
  const instruction = (id, facts) =>
    withGuide({ ...p, ...facts }).guide.find((g) => g.id === id).instruction;
  assert.match(instruction("next", { risk: "HIGH", disposition: null }), /clinician review/);
  assert.match(instruction("next", { disposition: "DISCHARGE_APPROVED" }), /written discharge plan/);
  assert.match(instruction("meds", { insulin: "Up" }), /insulin change/);
  assert.match(instruction("meds", { med_change: "Ch", insulin: "No" }), /medicine change/);
  assert.match(instruction("glucose", { glucose: ">300" }), /historical/);
  assert.match(instruction("glucose", { glucose: "None" }), /No serum glucose/);
  assert.match(instruction("a1c", { a1c: "None" }), /No HbA1c/);
  assert.match(instruction("follow", { number_inpatient: 0, number_emergency: 0 }), /phone number/);
  assert.match(instruction("follow", { number_inpatient: 2 }), /prior hospital/);
});
test("local topic retrieval, clinical boundaries and urgent language", () => {
  for (const [q, id] of [
    ["What can I eat for breakfast?", "food"],
    ["Can I walk after discharge?", "movement"],
    ["What is a good diet for diabetes?", "food"],
    ["How do I care for my toes?", "feet"],
    ["When to test my blood sugar?", "glucose"],
    ["How to manage my diabetes?", "manage"],
    ["Can I cure diabetes?", "manage"],
    ["Am I diabetic?", "clinical"],
    ["Should I double my dose of insulin?", "dose"],
    ["My blood sugar is 45 and I feel shaky", "symptoms"],
    ["I have chest pain after a meal", "urgent"],
    ["I can’t breathe after taking insulin", "urgent"],
    ["I have severe symptoms, can I take insulin?", "urgent"],
    ["What is the weather tomorrow?", null],
    ["", null],
  ])
    assert.equal(topicFor(q), id, q);
});

test("a demo signup has its own profile and survives logout without granting admin", async () => {
  const data = {
    username: "jane_demo",
    password: "demo-test-only",
    role: "STAFF",
    fullName: "Jane Demo",
  };
  await api("auth/logout", "POST");
  await assert.rejects(api("auth/signup", "POST", { ...data, role: "ADMIN" }));
  await api("auth/signup", "POST", data);
  await assert.rejects(api("auth/signup", "POST", data));
  const credentials = new URLSearchParams({ username: data.username, password: "incorrect" });
  await assert.rejects(api("auth/login", "POST", credentials));
  credentials.set("password", data.password);
  await api("auth/login", "POST", credentials);
  assert.equal((await api("auth/me")).display_name, "Jane Demo");
  assert.equal((await api("auth/me")).user_role, "STAFF");
  await api("auth/logout", "POST");
  assert.equal((await api("csrf")).authenticated, false);
  await api("auth/login", "POST", credentials);
  assert.equal((await api("auth/me")).username, data.username);
});
