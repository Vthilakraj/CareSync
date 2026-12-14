package com.caresync.repository;

import com.caresync.dto.Requests.PatientInput;
import com.caresync.model.Patient;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Repository;

@Repository
public class JdbcPatients implements PatientRepository {
  private final Store db;

  public JdbcPatients(Store db) {
    this.db = db;
  }

  public long create(PatientInput p) {
    return db.insert(
        "INSERT INTO patients(patient_code,name,age_group,gender,created_at) VALUES(?,?,?,?,?)",
        p.code().toUpperCase(Locale.ROOT),
        p.name().strip(),
        p.age(),
        p.gender(),
        LocalDateTime.now(ZoneOffset.UTC));
  }

  public Patient get(long id) {
    return db.sql()
        .queryForObject(
            "SELECT * FROM patients WHERE id=?",
            (r, n) ->
                new Patient(
                    id,
                    r.getString("patient_code"),
                    r.getString("name"),
                    r.getString("age_group"),
                    r.getString("gender")),
            id);
  }

  public void update(long id, PatientInput p) {
    get(id);
    db.sql()
        .update(
            "UPDATE patients SET patient_code=?, name=?, age_group=?, gender=? WHERE id=?",
            p.code().toUpperCase(Locale.ROOT),
            p.name().strip(),
            p.age(),
            p.gender(),
            id);
  }

  static String prefix(String term) {
    return term.strip()
            .toUpperCase(Locale.ROOT)
            .replace("!", "!!")
            .replace("%", "!%")
            .replace("_", "!_")
        + "%";
  }

  public Map<String, Object> search(String q, int page, int size) {
    String query = prefix(q);
    return db.page(
        """
        SELECT p.*,pr.id prediction_id,pr.risk,pr.probability,pr.created_at assessed_at
        """,
        """
FROM patients p LEFT JOIN predictions pr ON pr.id=(
  SELECT MAX(x.id) FROM predictions x JOIN encounters e ON e.id=x.encounter_id WHERE e.patient_id=p.id)
WHERE p.patient_code LIKE ? ESCAPE '!' OR UPPER(p.name) LIKE ? ESCAPE '!'
    OR UPPER(p.name) LIKE ? ESCAPE '!'
""",
        " ORDER BY p.id DESC",
        page,
        size,
        query,
        query,
        "% " + query);
  }
}
