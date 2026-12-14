package com.caresync.recommendation;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

/** Match educational text to documented facts without modifying the clinical plan. */
@Service
public class PatientGuide {
  private record Choice(Map<String, String> when, String instruction) {
    boolean matches(Map<String, Object> facts) {
      return when.entrySet().stream()
          .allMatch(e -> e.getValue().equals(Objects.toString(facts.get(e.getKey()), "")));
    }
  }

  private record Topic(String id, String title, String question, List<Choice> choices) {}

  public record Suggestion(String id, String title, String question, String instruction) {}

  private final List<Topic> topics;

  public PatientGuide(ObjectMapper json) throws IOException {
    try (var in = new ClassPathResource("patient-guide.json").getInputStream()) {
      topics = List.of(json.readValue(in, Topic[].class));
      for (var t : topics) {
        if (!t.choices.getLast().when.isEmpty())
          throw new IllegalStateException("Missing default for " + t.id);
      }
    }
  }

  public List<Suggestion> forAssessment(Map<String, Object> facts) {
    return topics.stream()
        .map(
            t ->
                new Suggestion(
                    t.id,
                    t.title,
                    t.question,
                    t.choices.stream()
                        .filter(c -> c.matches(facts))
                        .findFirst()
                        .orElseThrow()
                        .instruction))
        .toList();
  }
}
