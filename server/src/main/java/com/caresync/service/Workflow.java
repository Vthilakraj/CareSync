package com.caresync.service;

import com.caresync.dto.Requests.*;
import com.caresync.exception.Problem;
import com.caresync.model.Encounter;
import com.caresync.prediction.*;
import com.caresync.recommendation.RecommendationService;
import com.caresync.repository.*;
import java.time.*;
import java.util.*;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class Workflow {
  private final Store db;
  private final PatientRepository patients;
  private final RiskPredictor model;
  private final RiskPolicy policy;
  private final RecommendationService rules;

  public Workflow(
      Store db,
      PatientRepository patients,
      RiskPredictor model,
      RiskPolicy policy,
      RecommendationService rules) {
    this.db = db;
    this.patients = patients;
    this.model = model;
    this.policy = policy;
    this.rules = rules;
  }

  public long savePatient(Long id, PatientInput p, long actor) {
    boolean creating = id == null;
    if (creating) id = patients.create(p);
    else patients.update(id, p);
    db.audit(actor, creating ? "PATIENT_CREATED" : "PATIENT_UPDATED", id);
    return id;
  }

  public long record(EncounterInput v, long actor) {
    if (!Boolean.FALSE.equals(v.urgent()))
      throw new Problem("Immediate clinical assessment required under local protocol.");
    var patient = patients.get(v.patientId());
    long id = insertEncounter(v, patient.age(), patient.gender(), now());
    db.audit(actor, "ENCOUNTER_CREATED", id);
    return id;
  }

  long insertEncounter(EncounterInput v, String age, String gender, LocalDateTime when) {
    return db.insert(
        """
INSERT INTO encounters(patient_id,admitted_at,discharged_at,age_group,gender,time_in_hospital,
number_inpatient,number_emergency,number_outpatient,num_medications,number_diagnoses,
num_lab_procedures,a1c,glucose,insulin,med_change,diabetes_med,created_at)
VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
""",
        v.patientId(),
        v.discharge().minusDays(v.days()),
        v.discharge(),
        age,
        gender,
        v.days(),
        v.inpatient(),
        v.emergency(),
        v.outpatient(),
        v.medications(),
        v.diagnoses(),
        v.labs(),
        v.a1c(),
        v.glucose(),
        v.insulin(),
        v.change(),
        v.diabetesMed(),
        when);
  }

  private Encounter load(long id) {
    return db.sql()
        .queryForObject(
            "SELECT * FROM encounters WHERE id=? FOR UPDATE",
            (r, n) ->
                new Encounter(
                    id,
                    r.getString("age_group"),
                    r.getString("gender"),
                    new EncounterInput(
                        r.getLong("patient_id"),
                        r.getDate("discharged_at").toLocalDate(),
                        r.getInt("time_in_hospital"),
                        r.getInt("number_inpatient"),
                        r.getInt("number_emergency"),
                        r.getInt("number_outpatient"),
                        r.getInt("num_medications"),
                        r.getInt("number_diagnoses"),
                        r.getInt("num_lab_procedures"),
                        r.getString("a1c"),
                        r.getString("glucose"),
                        r.getString("insulin"),
                        r.getString("med_change"),
                        r.getString("diabetes_med"),
                        false)),
            id);
  }

  public long assess(EncounterInput v, long actor) {
    return predict(record(v, actor), actor);
  }

  public long predict(long encounter, long actor) {
    var e = load(encounter);
    var existing =
        db.sql()
            .queryForList("SELECT id FROM predictions WHERE encounter_id=?", Long.class, encounter);
    if (!existing.isEmpty()) return existing.getFirst();
    long id = score(e, actor, now());
    db.audit(actor, "PREDICTION_CREATED", id);
    return id;
  }

  long score(Encounter e, long actor, LocalDateTime when) {
    double p = model.probability(e.features());
    String risk = policy.risk(p);
    long id =
        db.insert(
            """
INSERT INTO predictions(encounter_id,probability,label,risk,model_version,mode,threshold_value,created_at)
VALUES(?,?,?,?,?,?,?,?)
""",
            e.id(),
            p,
            policy.label(p),
            risk,
            model.version(),
            model.mode(),
            policy.threshold(),
            when);
    for (var t : rules.suggestions(risk, e.values()))
      db.sql()
          .update(
              """
INSERT INTO action_tasks(prediction_id,rule_code,title,reason,status,owner_id,updated_at)
VALUES(?,?,?,?,'PENDING',?,?)
""",
              id,
              t.code(),
              t.title(),
              t.reason(),
              actor,
              when);
    return id;
  }

  public void updateTask(long id, TaskUpdate patch, long actor, boolean doctor) {
    var task = db.sql().queryForMap("SELECT * FROM action_tasks WHERE id=? FOR UPDATE", id);
    String before = (String) task.get("status");
    boolean schedule = patch.ownerId() != null || patch.dueAt() != null || patch.clearDue();
    String status = patch.status() == null ? before : patch.status();
    if (!doctor && (schedule || !"COMPLETED".equals(patch.status())))
      throw new AccessDeniedException("Clinician approval required");
    if (patch.status() == null && !schedule) throw new Problem("No change requested.");
    if (Set.of("COMPLETED", "DISMISSED").contains(before)
        || (patch.status() != null
            && !(before.equals("PENDING") && Set.of("APPROVED", "DISMISSED").contains(status)
                || before.equals("APPROVED") && Set.of("COMPLETED", "DISMISSED").contains(status))))
      throw new Problem("Task changed or needs clinician approval. Refresh and check its status.");
    if (patch.ownerId() != null
        && db.count(
                "SELECT COUNT(*) FROM users WHERE id=? AND enabled=TRUE AND user_role<>'ADMIN'",
                patch.ownerId())
            != 1) throw new Problem("Choose an active member of the care team.");
    if (patch.dueAt() != null && patch.dueAt().isBefore(now().toLocalDate()))
      throw new Problem("Choose today or a future due date.");
    Object due =
        patch.clearDue() ? null : patch.dueAt() != null ? patch.dueAt() : task.get("due_at");
    db.sql()
        .update(
            "UPDATE action_tasks SET status=?,owner_id=COALESCE(?,owner_id),due_at=?,updated_at=?"
                + " WHERE id=?",
            status,
            patch.ownerId(),
            due,
            now(),
            id);
    db.audit(actor, patch.status() == null ? "TASK_SCHEDULED" : "TASK_" + status, id);
  }

  public void review(long prediction, Review r, long actor) {
    db.sql()
        .update(
            "INSERT INTO clinical_reviews(prediction_id,reviewer_id,disposition,notes,created_at)"
                + " VALUES(?,?,?,?,?)",
            prediction,
            actor,
            r.disposition(),
            r.notes().strip(),
            now());
    db.audit(actor, "REVIEW_" + r.disposition(), prediction);
  }

  public void outcome(long encounter, Outcome r, long actor) {
    var discharge = load(encounter).values().discharge();
    long elapsed = java.time.temporal.ChronoUnit.DAYS.between(discharge, r.observedAt());
    if (elapsed < 0 || (r.earlyReadmission() ? elapsed >= 30 : elapsed < 30))
      throw new Problem(
          "Use the readmission date within 30 days, or confirm no early return after 30 days of"
              + " observation.");
    db.sql()
        .update(
            "INSERT INTO outcomes(encounter_id,early_readmission,observed_at,actor_id,created_at)"
                + " VALUES(?,?,?,?,?)",
            encounter,
            r.earlyReadmission(),
            r.observedAt(),
            actor,
            now());
    db.audit(actor, "OUTCOME_RECORDED", encounter);
  }

  static LocalDateTime now() {
    return LocalDateTime.now(ZoneOffset.UTC);
  }
}
