CREATE TABLE users (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 username VARCHAR(48) NOT NULL UNIQUE,
 display_name VARCHAR(80) NOT NULL,
 password_hash VARCHAR(100) NOT NULL,
 user_role VARCHAR(8) NOT NULL CHECK (user_role IN ('DOCTOR','STAFF','ADMIN')),
 enabled BOOLEAN NOT NULL
);
CREATE TABLE patients (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 patient_code VARCHAR(24) NOT NULL UNIQUE,
 name VARCHAR(80) NOT NULL,
 age_group VARCHAR(12) NOT NULL,
 gender VARCHAR(12) NOT NULL,
 created_at DATETIME(6) NOT NULL
);
CREATE INDEX patients_name ON patients(name);
CREATE TABLE encounters (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 patient_id BIGINT NOT NULL,
 admitted_at DATE NOT NULL,
 discharged_at DATE NOT NULL,
 age_group VARCHAR(12) NOT NULL,
 gender VARCHAR(12) NOT NULL,
 time_in_hospital INT NOT NULL CHECK (time_in_hospital BETWEEN 1 AND 14),
 number_inpatient INT NOT NULL,
 number_emergency INT NOT NULL,
 number_outpatient INT NOT NULL,
 num_medications INT NOT NULL,
 number_diagnoses INT NOT NULL,
 num_lab_procedures INT NOT NULL,
 a1c VARCHAR(8) NOT NULL,
 glucose VARCHAR(8) NOT NULL,
 insulin VARCHAR(8) NOT NULL,
 med_change VARCHAR(4) NOT NULL,
 diabetes_med VARCHAR(4) NOT NULL,
 created_at DATETIME(6) NOT NULL,
 FOREIGN KEY (patient_id) REFERENCES patients(id),
 CHECK (discharged_at > admitted_at)
);
CREATE INDEX patient_encounters ON encounters(patient_id,created_at);
CREATE TABLE predictions (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 encounter_id BIGINT NOT NULL UNIQUE,
 probability DOUBLE NOT NULL CHECK (probability BETWEEN 0 AND 1),
 label VARCHAR(3) NOT NULL CHECK (label IN ('YES','NO')),
 risk VARCHAR(6) NOT NULL CHECK (risk IN ('LOW','MEDIUM','HIGH')),
 model_version VARCHAR(48) NOT NULL,
 mode VARCHAR(12) NOT NULL,
 threshold_value DOUBLE NOT NULL,
 created_at DATETIME(6) NOT NULL,
 FOREIGN KEY (encounter_id) REFERENCES encounters(id)
);
CREATE INDEX prediction_time ON predictions(created_at,risk);
CREATE TABLE action_tasks (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 prediction_id BIGINT NOT NULL,
 rule_code VARCHAR(32) NOT NULL,
 title VARCHAR(100) NOT NULL,
 reason VARCHAR(320) NOT NULL,
 status VARCHAR(12) NOT NULL CHECK (status IN ('PENDING','APPROVED','COMPLETED','DISMISSED')),
 owner_id BIGINT NOT NULL,
 due_at DATE,
 updated_at DATETIME(6) NOT NULL,
 FOREIGN KEY (prediction_id) REFERENCES predictions(id),
 FOREIGN KEY (owner_id) REFERENCES users(id),
 UNIQUE (prediction_id,rule_code)
);
CREATE INDEX task_worklist ON action_tasks(status,due_at);
CREATE TABLE clinical_reviews (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 prediction_id BIGINT NOT NULL,
 reviewer_id BIGINT NOT NULL,
 disposition VARCHAR(36) NOT NULL,
 notes VARCHAR(1200) NOT NULL,
 created_at DATETIME(6) NOT NULL,
 FOREIGN KEY (prediction_id) REFERENCES predictions(id),
 FOREIGN KEY (reviewer_id) REFERENCES users(id)
);
CREATE INDEX reviews_by_prediction ON clinical_reviews(prediction_id,id);
CREATE TABLE outcomes (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 encounter_id BIGINT NOT NULL UNIQUE,
 early_readmission BOOLEAN NOT NULL,
 observed_at DATE NOT NULL,
 actor_id BIGINT NOT NULL,
 created_at DATETIME(6) NOT NULL,
 FOREIGN KEY (encounter_id) REFERENCES encounters(id),
 FOREIGN KEY (actor_id) REFERENCES users(id)
);
CREATE TABLE audit_events (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 actor_id BIGINT NOT NULL,
 event_action VARCHAR(90) NOT NULL,
 target_id BIGINT NOT NULL,
 created_at DATETIME(6) NOT NULL,
 FOREIGN KEY (actor_id) REFERENCES users(id)
);
CREATE INDEX audit_chronology ON audit_events(created_at);
