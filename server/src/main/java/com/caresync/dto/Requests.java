package com.caresync.dto;

import jakarta.validation.constraints.*;
import java.time.LocalDate;

public final class Requests {
  private Requests() {}

  public record PatientInput(
      @NotBlank @Pattern(regexp = "[A-Za-z0-9][A-Za-z0-9-]{1,23}") String code,
      @NotBlank @Size(max = 80) @Pattern(regexp = "[\\p{L}][\\p{L} .’'-]*") String name,
      @NotBlank
          @Pattern(regexp = "\\[(?:0-10|10-20|20-30|30-40|40-50|50-60|60-70|70-80|80-90|90-100)\\)")
          String age,
      @NotNull @Pattern(regexp = "Female|Male") String gender) {}

  public record EncounterInput(
      @NotNull @Positive Long patientId,
      @NotNull @PastOrPresent LocalDate discharge,
      @NotNull @Min(1) @Max(14) Integer days,
      @NotNull @Min(0) @Max(21) Integer inpatient,
      @NotNull @Min(0) @Max(76) Integer emergency,
      @NotNull @Min(0) @Max(42) Integer outpatient,
      @NotNull @Min(1) @Max(81) Integer medications,
      @NotNull @Min(1) @Max(16) Integer diagnoses,
      @NotNull @Min(1) @Max(132) Integer labs,
      @NotNull @Pattern(regexp = "None|Norm|>7|>8") String a1c,
      @NotNull @Pattern(regexp = "None|Norm|>200|>300") String glucose,
      @NotNull @Pattern(regexp = "No|Steady|Up|Down") String insulin,
      @NotNull @Pattern(regexp = "Ch|No") String change,
      @NotNull @Pattern(regexp = "Yes|No") String diabetesMed,
      @NotNull
          @AssertFalse(
              message =
                  "symptoms require immediate clinical assessment under local protocol. Do not use"
                      + " a score.")
          Boolean urgent) {}

  public record TaskUpdate(
      @Pattern(regexp = "APPROVED|COMPLETED|DISMISSED") String status,
      @Positive Long ownerId,
      LocalDate dueAt,
      boolean clearDue) {}

  public record Review(
      @NotNull @Pattern(regexp = "DISCHARGE_APPROVED|FURTHER_ASSESSMENT|ADMISSION_CONSIDERED|OTHER")
          String disposition,
      @NotBlank @Size(max = 1200) String notes) {}

  public record Outcome(
      @NotNull Boolean earlyReadmission, @NotNull @PastOrPresent LocalDate observedAt) {}
}
