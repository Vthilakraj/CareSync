package com.caresync.service;

import com.caresync.exception.Problem;
import com.caresync.repository.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.*;
import org.springframework.stereotype.Service;

@Service
public class Insights {
  public record Range(LocalDate from, LocalDate to) {
    public Range {
      if (to == null) to = LocalDate.now(ZoneOffset.UTC);
      if (from == null) from = to.minusDays(29);
      if (from.isAfter(to)
          || ChronoUnit.DAYS.between(from, to) > 365
          || to.isAfter(LocalDate.now(ZoneOffset.UTC)))
        throw new Problem("Choose a past or current period of 1–366 days.");
    }
  }

  private final Store db;

  public Insights(Store db) {
    this.db = db;
  }

  public abstract static class Report {
    public abstract String header();

    public abstract String line(Map<String, Object> item);

    public String render(List<Map<String, Object>> rows) {
      return header() + "\r\n" + rows.stream().map(this::line).collect(Collectors.joining("\r\n"));
    }
  }

  public static final class RiskCsv extends Report {
    public String header() {
      return "assessment_id,assessed_utc,probability,risk,label,model,threshold,disposition";
    }

    public String line(Map<String, Object> item) {
      return Stream.of(
              "id",
              "created_at",
              "probability",
              "risk",
              "label",
              "model_version",
              "threshold_value",
              "disposition")
          .map(k -> Objects.toString(item.get(k), "PENDING"))
          .collect(Collectors.joining(","));
    }
  }

  public String report(Range r) {
    return new RiskCsv()
        .render(
            db.sql()
                .queryForList(
                    "SELECT pr.*,r.disposition "
                        + ReadModel.JOIN
                        + " WHERE pr.created_at>=? AND pr.created_at<? ORDER BY pr.created_at DESC",
                    r.from(),
                    r.to().plusDays(1)));
  }

  public Map<String, Object> analytics(Range r) {
    var series =
        db.sql()
            .queryForList(
                """
SELECT CAST(pr.created_at AS DATE) day_key,COUNT(*) total,
SUM(CASE WHEN pr.risk='HIGH' THEN 1 ELSE 0 END) high_count,
SUM(CASE WHEN pr.risk='MEDIUM' THEN 1 ELSE 0 END) medium_count,
SUM(CASE WHEN pr.risk='LOW' THEN 1 ELSE 0 END) low_count,
SUM(CASE WHEN r.prediction_id IS NULL THEN 1 ELSE 0 END) pending,
SUM(CASE WHEN pr.label='YES' THEN 1 ELSE 0 END) yes_count,
SUM(CASE WHEN o.early_readmission=TRUE THEN 1 ELSE 0 END) readmissions,COUNT(o.id) observations
FROM predictions pr
LEFT JOIN (SELECT DISTINCT prediction_id FROM clinical_reviews) r ON r.prediction_id=pr.id
LEFT JOIN outcomes o ON o.encounter_id=pr.encounter_id
WHERE pr.created_at>=? AND pr.created_at<? GROUP BY CAST(pr.created_at AS DATE) ORDER BY day_key
""",
                r.from(),
                r.to().plusDays(1));
    var tasks =
        db.sql()
            .queryForList(
                """
SELECT CAST(pr.created_at AS DATE) day_key,COUNT(*) total FROM action_tasks t
JOIN predictions pr ON t.prediction_id=pr.id WHERE t.status IN ('PENDING','APPROVED')
AND pr.created_at>=? AND pr.created_at<? GROUP BY CAST(pr.created_at AS DATE)
""",
                r.from(),
                r.to().plusDays(1));
    var patients =
        db.sql()
            .queryForList(
                """
                SELECT CAST(created_at AS DATE) day_key,COUNT(*) total FROM patients
                WHERE created_at>=? AND created_at<? GROUP BY CAST(created_at AS DATE)
                """,
                r.from(),
                r.to().plusDays(1));
    var counts = counts();
    return Map.of(
        "from",
        r.from(),
        "to",
        r.to(),
        "series",
        series,
        "tasks",
        tasks,
        "registrations",
        patients,
        "patients",
        db.count("SELECT COUNT(*) FROM patients WHERE created_at<?", r.to().plusDays(1)),
        "open",
        counts.get("open"),
        "pending",
        counts.get("pending"));
  }

  public Map<String, Long> counts() {
    return Map.of(
        "open",
        db.count("SELECT COUNT(*) FROM action_tasks WHERE status IN ('PENDING','APPROVED')"),
        "pending",
        db.count(
            "SELECT COUNT(*) FROM predictions pr WHERE NOT EXISTS(SELECT 1 FROM clinical_reviews r"
                + " WHERE r.prediction_id=pr.id)"));
  }

  // Keep only the 5 highest probabilities awaiting review, breaking ties by recency.
  public List<Map<String, Object>> priorities() {
    Comparator<Map<String, Object>> rank =
        Comparator.<Map<String, Object>>comparingDouble(
                m -> ((Number) m.get("probability")).doubleValue())
            .thenComparingLong(m -> ((Number) m.get("id")).longValue());
    var queue = new PriorityQueue<>(rank);
    db.sql()
        .query(
            ReadModel.SUMMARY + ReadModel.JOIN + " WHERE r.id IS NULL",
            rs -> {
              while (rs.next()) {
                queue.add(
                    Map.of(
                        "id",
                        rs.getLong("id"),
                        "name",
                        rs.getString("name"),
                        "risk",
                        rs.getString("risk"),
                        "patient_code",
                        rs.getString("patient_code"),
                        "probability",
                        rs.getDouble("probability")));
                if (queue.size() > 5) queue.poll();
              }
              return null;
            });
    return queue.stream().sorted(rank.reversed()).toList();
  }
}
