package com.caresync;

import static org.junit.jupiter.api.Assertions.*;

import com.caresync.dto.Requests.EncounterInput;
import com.caresync.exception.Problem;
import com.caresync.model.*;
import com.caresync.prediction.*;
import com.caresync.recommendation.RecommendationService;
import com.caresync.service.Insights;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Path;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;

class ModelTest {
  record Reference(Map<String, Object> features, double probability) {}

  private static List<Reference> references() throws Exception {
    return new ObjectMapper()
        .readValue(Path.of("../model-artifacts/fixtures.json").toFile(), new TypeReference<>() {});
  }

  @Test
  void javaReproducesPython() throws Exception {
    RiskPredictor predictor = new LogisticPredictor();
    var fixtures = references();
    assertEquals(4, fixtures.size());
    for (var f : fixtures)
      assertEquals(f.probability(), predictor.probability(f.features()), 1e-12);
  }

  @Test
  void unknownAndMissingAreRejected() throws Exception {
    var model = new LogisticPredictor();
    var raw = new HashMap<>(references().getFirst().features());
    raw.put("A1Cresult", "6.3");
    assertThrows(Problem.class, () -> model.probability(raw));
    raw.put("A1Cresult", "None");
    raw.remove("num_medications");
    assertThrows(Problem.class, () -> model.probability(raw));
  }

  @Test
  void stableForLargeMagnitudes() {
    assertEquals(0, LogisticPredictor.sigmoid(-10000));
    assertEquals(.5, LogisticPredictor.sigmoid(0));
    assertEquals(1, LogisticPredictor.sigmoid(10000));
  }

  @Test
  void thresholdEdgesAreInclusive() {
    var policy = new RiskPolicy(.30, .70, .50);
    assertEquals("LOW", policy.risk(Math.nextDown(.30)));
    assertEquals("MEDIUM", policy.risk(.30));
    assertEquals("MEDIUM", policy.risk(Math.nextDown(.70)));
    assertEquals("HIGH", policy.risk(.70));
    assertEquals("NO", policy.label(Math.nextDown(.50)));
    assertEquals("YES", policy.label(.50));
    assertEquals("YES", new RiskPolicy(.30, .70, .13).label(.13));
    assertThrows(IllegalArgumentException.class, () -> new RiskPolicy(.7, .3, .5));
  }

  @Test
  void rulesRespondToInputsWithoutOrderingTreatment() {
    var input =
        new EncounterInput(
            1L, LocalDate.now(), 7, 3, 1, 0, 13, 5, 36, ">7", "Norm", "No", "No", "Yes", false);
    var rules = new RecommendationService();
    assertEquals(
        List.of("EDUCATION", "FOLLOW_UP"),
        rules.suggestions("LOW", input).stream().map(t -> t.code()).toList());
    assertEquals("BARRIERS", rules.suggestions("MEDIUM", input).getFirst().code());
    assertEquals(
        List.of("PRIORITY", "MEDICATION", "MONITORING", "FOLLOW_UP"),
        rules.suggestions("HIGH", input).stream().map(t -> t.code()).toList());
    var e = new Encounter(1, "[60-70)", "Female", input);
    assertEquals(14, e.features().size());
    assertFalse(e.features().containsKey("patient_nbr"));
    assertThrows(Problem.class, () -> new Patient(0, "", "", "", ""));
  }

  @Test
  void csvOmitsNotesAndIdentifiersOfPatients() {
    Insights.Report report = new Insights.RiskCsv();
    String csv =
        report.render(
            List.of(
                Map.of(
                    "id",
                    1,
                    "name",
                    "Hidden",
                    "notes",
                    "confidential",
                    "probability",
                    .25,
                    "risk",
                    "LOW")));
    assertTrue(csv.contains(".25,LOW"));
    assertFalse(csv.contains("Hidden") || csv.contains("confidential"));
    assertThrows(
        Problem.class, () -> new Insights.Range(LocalDate.now(), LocalDate.now().minusDays(1)));
  }
}
