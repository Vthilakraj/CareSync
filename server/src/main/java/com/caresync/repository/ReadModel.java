package com.caresync.repository;

import java.util.*;
import org.springframework.stereotype.Repository;

@Repository
public class ReadModel {
  private static final String DETAILS =
      """
 JOIN encounters e ON pr.encounter_id=e.id JOIN patients p ON p.id=e.patient_id
LEFT JOIN clinical_reviews r ON r.id=(SELECT MAX(r2.id) FROM clinical_reviews r2 WHERE r2.prediction_id=pr.id)
""";
  public static final String JOIN = " FROM predictions pr " + DETAILS;
  public static final String SUMMARY =
      """
SELECT pr.*,p.name,p.patient_code,p.id patient_id,e.age_group,e.gender,e.discharged_at,r.disposition
""";
  private final Store db;

  public ReadModel(Store db) {
    this.db = db;
  }

  public Map<String, Object> predictions(String q, String risk, String review, int page, int size) {
    if (q.isBlank() && review.isEmpty() && risk.isEmpty()) {
      // For the most common view, join patient and review details after pagination.
      Store.validatePage(page, size);
      String recent =
          " FROM (SELECT * FROM predictions ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?) pr ";
      var rows =
          db.sql()
              .queryForList(
                  SUMMARY + recent + DETAILS + " ORDER BY pr.created_at DESC,pr.id DESC",
                  size,
                  size * page);
      return Map.of(
          "items",
          rows,
          "total",
          db.count("SELECT COUNT(*) FROM predictions"),
          "page",
          page,
          "size",
          size);
    }
    String term = JdbcPatients.prefix(q);
    return db.page(
        SUMMARY,
        JOIN
            + """
WHERE (p.patient_code LIKE ? ESCAPE '!' OR UPPER(p.name) LIKE ? ESCAPE '!' OR UPPER(p.name) LIKE ? ESCAPE '!')
  AND (?='' OR pr.risk=?) AND (?='' OR (?='PENDING' AND r.id IS NULL) OR (?='REVIEWED' AND r.id IS NOT NULL))
""",
        " ORDER BY pr.created_at DESC,pr.id DESC",
        page,
        size,
        term,
        term,
        "% " + term,
        risk,
        risk,
        review,
        review,
        review);
  }

  public List<?> history(long patient) {
    return db.sql()
        .queryForList(
            """
SELECT e.*,pr.probability,pr.id prediction_id,pr.risk,pr.label FROM encounters e
LEFT JOIN predictions pr ON pr.encounter_id=e.id WHERE e.patient_id=? ORDER BY e.created_at DESC
""",
            patient);
  }

  public Map<String, Object> prediction(long id) {
    var data =
        db.sql()
            .queryForMap(
                SUMMARY
                    + ",e.time_in_hospital,e.number_inpatient,e.number_emergency,e.number_outpatient,"
                    + "e.num_medications,e.number_diagnoses,e.num_lab_procedures,e.a1c,e.glucose,e.insulin,e.med_change,e.diabetes_med,o.early_readmission,o.observed_at"
                    + " "
                    + JOIN
                    + "LEFT JOIN outcomes o ON o.encounter_id=e.id WHERE pr.id=?",
                id);
    data.put("tasks", tasks(id));
    data.put(
        "reviews",
        db.sql()
            .queryForList(
                """
                SELECT r.*,u.display_name FROM clinical_reviews r JOIN users u ON r.reviewer_id=u.id
                WHERE prediction_id=? ORDER BY r.id DESC
                """,
                id));
    return data;
  }

  public List<?> tasks(long prediction) {
    return db.sql()
        .queryForList(
            """
            SELECT t.*,u.display_name FROM action_tasks t JOIN users u ON u.id=t.owner_id
            WHERE t.prediction_id=? ORDER BY t.id
            """,
            prediction);
  }

  public Map<String, Object> worklist(String status, String rule, String q, int page, int size) {
    String term = JdbcPatients.prefix(q);
    return db.page(
        """
        SELECT t.*,u.display_name,p.name,p.patient_code,pr.risk
        """,
        """
FROM action_tasks t JOIN users u ON u.id=t.owner_id JOIN predictions pr ON pr.id=t.prediction_id
JOIN encounters e ON e.id=pr.encounter_id JOIN patients p ON p.id=e.patient_id
WHERE ((?='OPEN' AND t.status IN ('PENDING','APPROVED')) OR t.status=? OR ?='')
    AND (?='' OR t.rule_code=?) AND (p.patient_code LIKE ? ESCAPE '!' OR UPPER(p.name) LIKE ? ESCAPE '!'
    OR UPPER(p.name) LIKE ? ESCAPE '!')
""",
        " ORDER BY CASE WHEN t.due_at IS NULL THEN 1 ELSE 0 END,t.due_at,t.updated_at DESC,t.id"
            + " DESC",
        page,
        size,
        status,
        status,
        status,
        rule,
        rule,
        term,
        term,
        "% " + term);
  }
}
