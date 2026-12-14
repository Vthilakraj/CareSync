CREATE INDEX prediction_recent ON predictions(created_at, id);
CREATE INDEX patient_registered ON patients(created_at);
