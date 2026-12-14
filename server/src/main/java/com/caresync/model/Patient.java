package com.caresync.model;

import com.caresync.exception.Problem;

public record Patient(long id, String code, String name, String age, String gender) {
  public Patient {
    if (id < 1 || name == null || name.isBlank() || code == null || code.isBlank())
      throw new Problem("Invalid patient record.");
  }
}
