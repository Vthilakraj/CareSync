package com.caresync.controller;

import com.caresync.dto.Requests.*;
import com.caresync.model.Patient;
import com.caresync.recommendation.PatientGuide;
import com.caresync.repository.*;
import com.caresync.service.*;
import com.caresync.service.Insights.Range;
import jakarta.validation.Valid;
import java.security.Principal;
import java.time.LocalDate;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class CareApi {
  private static final String TEAM = "hasAnyRole('DOCTOR','STAFF')";
  private final Store db;
  private final PatientRepository patients;
  private final Workflow flow;
  private final ReadModel read;
  private final Insights stats;
  private final PatientGuide guide;

  public CareApi(
      Store db,
      PatientRepository patients,
      Workflow flow,
      ReadModel read,
      Insights stats,
      PatientGuide guide) {
    this.db = db;
    this.patients = patients;
    this.flow = flow;
    this.read = read;
    this.stats = stats;
    this.guide = guide;
  }

  private Map<String, Object> withGuide(long id) {
    var data = read.prediction(id);
    data.put("guide", guide.forAssessment(data));
    return data;
  }

  private long actor(Principal user) {
    return db.user(user.getName());
  }

  @GetMapping("/patients")
  Object list(
      @RequestParam(defaultValue = "") String q,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "12") int size) {
    return patients.search(q, page, size);
  }

  @GetMapping("/patients/{id}")
  Object patient(@PathVariable long id) {
    return Map.of("patient", patients.get(id), "history", read.history(id));
  }

  @PostMapping("/patients")
  @PreAuthorize(TEAM)
  Patient register(@Valid @RequestBody PatientInput input, Principal user) {
    return patients.get(flow.savePatient(null, input, actor(user)));
  }

  @PutMapping("/patients/{id}")
  @PreAuthorize(TEAM)
  Patient update(@PathVariable long id, @Valid @RequestBody PatientInput input, Principal user) {
    return patients.get(flow.savePatient(id, input, actor(user)));
  }

  @PostMapping("/encounters")
  @PreAuthorize(TEAM)
  Object record(@Valid @RequestBody EncounterInput input, Principal user) {
    return Map.of("id", flow.record(input, actor(user)));
  }

  @PostMapping("/encounters/{id}/predictions")
  @PreAuthorize(TEAM)
  Object predict(@PathVariable long id, Principal user) {
    return withGuide(flow.predict(id, actor(user)));
  }

  @PostMapping("/assessments")
  @PreAuthorize(TEAM)
  Object assess(@Valid @RequestBody EncounterInput input, Principal user) {
    return withGuide(flow.assess(input, actor(user)));
  }

  @GetMapping("/predictions")
  Object predictions(
      @RequestParam(defaultValue = "") String q,
      @RequestParam(defaultValue = "") String risk,
      @RequestParam(defaultValue = "") String review,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "12") int size) {
    return read.predictions(q, risk, review, page, size);
  }

  @GetMapping("/predictions/{id}")
  Object get(@PathVariable long id) {
    return withGuide(id);
  }

  @GetMapping("/predictions/{id}/tasks")
  Object tasks(@PathVariable long id) {
    return read.tasks(id);
  }

  @GetMapping("/tasks")
  Object tasks(
      @RequestParam(defaultValue = "OPEN") String status,
      @RequestParam(defaultValue = "") String rule,
      @RequestParam(defaultValue = "") String q,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "12") int size) {
    return read.worklist(status, rule, q, page, size);
  }

  @PatchMapping("/tasks/{id}")
  @PreAuthorize(TEAM)
  void change(@PathVariable long id, @RequestBody @Valid TaskUpdate update, Authentication auth) {
    flow.updateTask(
        id,
        update,
        actor(auth),
        auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_DOCTOR")));
  }

  @PostMapping("/predictions/{id}/reviews")
  @PreAuthorize("hasRole('DOCTOR')")
  void review(@PathVariable long id, @Valid @RequestBody Review review, Principal user) {
    flow.review(id, review, actor(user));
  }

  @PostMapping("/encounters/{id}/outcomes")
  @PreAuthorize(TEAM)
  void outcome(@PathVariable long id, @Valid @RequestBody Outcome outcome, Principal user) {
    flow.outcome(id, outcome, actor(user));
  }

  @GetMapping("/analytics")
  Object analytics(
      @RequestParam(required = false) LocalDate from,
      @RequestParam(required = false) LocalDate to) {
    return stats.analytics(new Range(from, to));
  }

  @GetMapping("/counts")
  Object counts() {
    return stats.counts();
  }

  @GetMapping("/priorities")
  Object priorities() {
    return stats.priorities();
  }

  @GetMapping(value = "/reports/risk.csv", produces = "text/csv")
  @PreAuthorize("hasAnyRole('ADMIN','DOCTOR')")
  ResponseEntity<String> report(
      @RequestParam(required = false) LocalDate from,
      @RequestParam(required = false) LocalDate to,
      Principal user) {
    String csv = stats.report(new Range(from, to));
    db.audit(actor(user), "RISK_EXPORT", 0);
    return ResponseEntity.ok()
        .header("Content-Disposition", "attachment; filename=caresync-risk.csv")
        .body(csv);
  }

  @GetMapping("/audit")
  @PreAuthorize("hasAnyRole('ADMIN','DOCTOR')")
  Object audit(@RequestParam(defaultValue = "0") int page) {
    return db.page(
        "SELECT a.*,u.display_name ",
        "FROM audit_events a JOIN users u ON a.actor_id=u.id",
        " ORDER BY a.id DESC",
        page,
        20);
  }
}
