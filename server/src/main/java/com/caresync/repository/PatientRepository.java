package com.caresync.repository;

import com.caresync.dto.Requests.PatientInput;
import com.caresync.model.Patient;
import java.util.Map;

public interface PatientRepository {
  long create(PatientInput input);

  Patient get(long id);

  void update(long id, PatientInput input);

  Map<String, Object> search(String q, int page, int size);
}
