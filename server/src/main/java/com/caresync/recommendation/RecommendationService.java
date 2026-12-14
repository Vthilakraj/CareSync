package com.caresync.recommendation;

import com.caresync.dto.Requests.EncounterInput;
import java.util.*;
import org.springframework.stereotype.Service;

@Service
public class RecommendationService {
  public record Task(String code, String title, String reason) {}

  public List<Task> suggestions(String risk, EncounterInput e) {
    var tasks = new ArrayList<Task>();
    switch (risk) {
      case "LOW" ->
          tasks.add(
              new Task(
                  "EDUCATION",
                  "Review discharge education",
                  "Routine review of the written plan and questions about care at home."));
      case "MEDIUM" ->
          tasks.add(
              new Task(
                  "BARRIERS",
                  "Review follow-up barriers",
                  "Check for transport, scheduling or access concerns with the patient."));
      case "HIGH" ->
          tasks.add(
              new Task(
                  "PRIORITY",
                  "Prioritize clinician review",
                  "The high demo band calls for a clinician to review readiness and unresolved"
                      + " concerns."));
      default -> throw new IllegalArgumentException("Unknown band");
    }
    if (!risk.equals("LOW") || e.change().equals("Ch"))
      tasks.add(
          new Task(
              "MEDICATION",
              "Verify medication understanding",
              e.change().equals("Ch")
                  ? "A medication change was recorded. Reconcile the list with the care team."
                  : "Check understanding of the clinician-approved medication list."));
    if (!risk.equals("LOW") || !e.insulin().equals("No"))
      tasks.add(
          new Task(
              "MONITORING",
              "Confirm monitoring education",
              "Review understanding of the agreed glucose monitoring plan and who to contact."));
    tasks.add(
        new Task(
            "FOLLOW_UP",
            "Coordinate follow-up",
            e.inpatient() > 0
                ? "Prior inpatient visits recorded. Confirm arrangements with the clinician."
                : "Confirm the approved follow-up plan, contact details and appointment."));
    return List.copyOf(tasks);
  }
}
