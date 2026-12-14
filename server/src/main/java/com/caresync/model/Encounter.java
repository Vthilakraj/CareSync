package com.caresync.model;

import static java.util.Map.entry;

import com.caresync.dto.Requests.EncounterInput;
import com.caresync.exception.Problem;
import java.util.Map;

public record Encounter(long id, String age, String gender, EncounterInput values) {
  public Encounter {
    if (values == null || !Boolean.FALSE.equals(values.urgent()))
      throw new Problem("Check for urgent symptoms before assessment.");
  }

  public Map<String, Object> features() {
    var v = values;
    return Map.ofEntries(
        entry("age", age),
        entry("gender", gender),
        entry("time_in_hospital", v.days()),
        entry("number_inpatient", v.inpatient()),
        entry("number_emergency", v.emergency()),
        entry("number_outpatient", v.outpatient()),
        entry("num_medications", v.medications()),
        entry("number_diagnoses", v.diagnoses()),
        entry("num_lab_procedures", v.labs()),
        entry("A1Cresult", v.a1c()),
        entry("max_glu_serum", v.glucose()),
        entry("insulin", v.insulin()),
        entry("change", v.change()),
        entry("diabetesMed", v.diabetesMed()));
  }
}
