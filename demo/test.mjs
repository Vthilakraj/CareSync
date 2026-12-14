import { test } from "node:test";
import assert from "node:assert/strict";
import { api, score, exportCsv } from "./store.mjs";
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
