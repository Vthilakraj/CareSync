package com.caresync.prediction;

import java.util.Map;

public interface RiskPredictor {
  double probability(Map<String, Object> features);

  String version();

  String mode();
}
