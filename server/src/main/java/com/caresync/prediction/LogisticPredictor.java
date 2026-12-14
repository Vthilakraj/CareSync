package com.caresync.prediction;

import com.caresync.exception.Problem;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

@Component
public class LogisticPredictor implements RiskPredictor {
  @JsonIgnoreProperties(ignoreUnknown = true)
  record Artifact(
      String version,
      List<String> numeric,
      List<String> categorical,
      double[] means,
      double[] scales,
      List<List<String>> categories,
      double[] weights,
      double intercept,
      List<String> featureOrder) {}

  private final Artifact model;

  public LogisticPredictor() throws IOException {
    try (var in = new ClassPathResource("model/logistic.json").getInputStream()) {
      model = new ObjectMapper().readValue(in, Artifact.class);
    }
    var order = new ArrayList<>(model.numeric());
    for (int i = 0; i < model.categorical().size(); i++) {
      String key = model.categorical().get(i);
      for (String category : model.categories().get(i)) order.add(key + "_" + category);
    }
    if (!order.equals(model.featureOrder())
        || order.size() != model.weights().length
        || Arrays.stream(model.scales()).anyMatch(s -> !(s > 0)))
      throw new IllegalStateException("Inconsistent model artifact");
  }

  public String version() {
    return model.version();
  }

  public String mode() {
    return "TRAINED";
  }

  public static double sigmoid(double z) {
    if (z >= 0) return 1 / (1 + Math.exp(-z));
    double exp = Math.exp(z);
    return exp / (1 + exp);
  }

  public double probability(Map<String, Object> data) {
    double z = model.intercept();
    int offset = 0;
    for (String key : model.numeric()) {
      if (!(data.get(key) instanceof Number n) || !Double.isFinite(n.doubleValue()))
        throw new Problem("Missing or invalid " + key);
      z +=
          (n.doubleValue() - model.means()[offset])
              / model.scales()[offset]
              * model.weights()[offset];
      offset++;
    }
    int i = 0;
    for (String key : model.categorical()) {
      List<String> values = model.categories().get(i++);
      int active = values.indexOf(data.get(key));
      if (active < 0) throw new Problem("Missing or invalid " + key);
      z += model.weights()[offset + active];
      offset += values.size();
    }
    return sigmoid(z);
  }
}
