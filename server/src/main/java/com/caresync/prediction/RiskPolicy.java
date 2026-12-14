package com.caresync.prediction;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public record RiskPolicy(double medium, double high, double threshold) {
  public RiskPolicy(
      @Value("${care.medium}") double medium,
      @Value("${care.high}") double high,
      @Value("${care.threshold}") double threshold) {
    if (!(medium > 0 && medium < high && high < 1 && threshold > 0 && threshold < 1))
      throw new IllegalArgumentException("Invalid software thresholds");
    this.medium = medium;
    this.high = high;
    this.threshold = threshold;
  }

  public String risk(double p) {
    return p >= high ? "HIGH" : p >= medium ? "MEDIUM" : "LOW";
  }

  public String label(double p) {
    return p >= threshold ? "YES" : "NO";
  }
}
