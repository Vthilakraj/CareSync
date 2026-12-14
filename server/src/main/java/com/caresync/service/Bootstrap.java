package com.caresync.service;

import com.caresync.dto.Requests.EncounterInput;
import com.caresync.model.*;
import com.caresync.repository.Store;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class Bootstrap {
  private final Store db;
  private final Workflow flow;
  private final PasswordEncoder encoder;
  private final Environment env;
  private final boolean demo;

  public Bootstrap(
      Store db,
      Workflow flow,
      PasswordEncoder encoder,
      Environment env,
      @Value("${care.demo}") boolean demo) {
    this.db = db;
    this.flow = flow;
    this.encoder = encoder;
    this.env = env;
    this.demo = demo;
  }

  @Transactional
  public void initialize() {
    if (!demo) db.sql().update("UPDATE users SET enabled=FALSE WHERE username LIKE 'demo-%'");
    if (demo && db.count("SELECT COUNT(*) FROM users WHERE username NOT LIKE 'demo-%'") > 0)
      throw new IllegalStateException("Use a separate empty database for demo mode.");
    String[] roles = {"DOCTOR", "STAFF", "ADMIN"};
    String[] names = {"Dr. Nivas Puli", "Alex Rivera", "Sam Taylor"};
    for (int i = 0; i < roles.length; i++) {
      String role = roles[i], username = (demo ? "demo-" : "") + role.toLowerCase(Locale.ROOT);
      String password = demo ? UUID.randomUUID().toString() : env.getProperty(role + "_PASSWORD");
      if (db.count("SELECT COUNT(*) FROM users WHERE username=?", username) > 0) {
        if (demo)
          db.sql().update("UPDATE users SET enabled=TRUE, display_name=? WHERE username=?", names[i], username);
        continue;
      }
      if (password == null || password.isBlank()) continue;
      if (password.length() < 12
          || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72)
        throw new IllegalArgumentException(
            "Use 12 or more characters and at most 72 bytes per password.");
      db.sql()
          .update(
              "INSERT INTO users(username,display_name,password_hash,user_role,enabled)"
                  + " VALUES(?,?,?,?,TRUE)",
              username,
              names[i],
              encoder.encode(password),
              role);
    }
    if (db.count("SELECT COUNT(*) FROM users WHERE enabled=TRUE") == 0)
      throw new IllegalStateException(
          "Configure DOCTOR_PASSWORD or run a separate synthetic database with DEMO=true.");
    if (demo && db.count("SELECT COUNT(*) FROM patients") == 0) seed();
  }

  // Deliberately enriched fictional cohort to exercise all bands, not an estimate of prevalence.
  private void seed() {
    String[] first =
        "Amara James Olivia Arjun Aisha Daniel Priya Noah Isabella Raj Sofia Liam Hana Aarav Zoe Lucas Mia Mateo Anika Ethan Elena Ian Riya Michael Sara Benjamin Taylor Oliver Emily David Grace Ryan"
            .split(" ");
    String[] last =
        "Johnson Chen Sharma Brooks Patel Wilson Kim Davis Garcia Rao Smith Miller Rodriguez Brown Nguyen Singh Carter Ahmed Ali Kapoor Morgan Lee Robinson Williams Park Anderson Ellis Young Harris Morris"
            .split(" ");
    int[] low = {9, 11, 8, 13, 10, 15, 12, 10, 16, 12, 21, 17, 23, 19};
    int[] medium = {5, 7, 5, 8, 7, 5, 9, 6, 8, 5, 11, 8, 13, 11};
    int[] high = {3, 2, 5, 3, 5, 2, 4, 2, 4, 3, 6, 4, 7, 4};
    var random = new Random(4567);
    long doctor = db.user("demo-doctor"), staff = db.user("demo-staff");
    var today = Workflow.now();
    int serial = 0;
    for (int ago = 59; ago >= 0; ago--) {
      int i = 13 - ago;
      int l = i < 0 ? random.nextInt(3, 13) : low[i];
      int m = i < 0 ? random.nextInt(2, 8) : medium[i];
      int h = i < 0 ? random.nextInt(1, 5) : high[i];
      List<Integer> bands = new ArrayList<>();
      for (int b = 0; b < l + m + h; b++) bands.add(b < l ? 0 : b < l + m ? 1 : 2);
      Collections.shuffle(bands, random);
      if (ago == 0) {
        int[] recent = {2, 1, 0, 2, 0, 1};
        for (int k = 0; k < recent.length; k++)
          Collections.swap(bands, bands.indexOf(recent[k]), bands.size() - k - 1);
      }
      for (int j = 0; j < bands.size(); j++) {
        int band = bands.get(j), k = bands.size() - 1 - j;
        int minute = ago == 0 ? Math.max(1, today.getHour() * 60 + today.getMinute()) : 1100;
        var at =
            today
                .minusDays(ago)
                .toLocalDate()
                .atStartOfDay()
                .plusSeconds((long) minute * 60 * (j + 1) / (bands.size() + 1));
        String name =
            first[serial % first.length]
                + " "
                + last[(serial / first.length + serial * 7) % last.length];
        if (ago == 0 && k < 6)
          name =
              new String[] {
                    "Evelyn Carter",
                    "James Wilson",
                    "Ananya Rao",
                    "Michael Chen",
                    "Sophia Patel",
                    "Noah Brooks"
                  }
                  [k];
        String gender = serial % 2 == 0 ? "Female" : "Male";
        if (ago == 0 && k < 6) gender = k % 2 == 0 ? "Female" : "Male";
        int age = random.nextInt(4, 9) * 10;
        String group = "[" + age + "-" + (age + 10) + ")";
        long patient =
            db.insert(
                "INSERT INTO patients(patient_code,name,age_group,gender,created_at)"
                    + " VALUES(?,?,?,?,?)",
                "P" + (1001 + serial++),
                name,
                group,
                gender,
                at.minusSeconds(5));
        int days = random.nextInt(2, 12);
        var e =
            new EncounterInput(
                patient,
                at.toLocalDate(),
                days,
                switch (band) {
                  case 0 -> random.nextInt(0, 4);
                  case 1 -> random.nextInt(6, 10);
                  default -> random.nextInt(13, 17);
                },
                random.nextInt(0, 4),
                random.nextInt(0, 6),
                random.nextInt(8, 27),
                random.nextInt(5, 10),
                random.nextInt(20, 81),
                random.nextBoolean() ? ">7" : "None",
                random.nextBoolean() ? "Norm" : "None",
                band == 0 ? "No" : "Steady",
                band == 0 ? "No" : "Ch",
                "Yes",
                false);
        long encounter = flow.insertEncounter(e, group, gender, at);
        long prediction = flow.score(new Encounter(encounter, group, gender, e), doctor, at);
        boolean pending = ago < 7 && random.nextInt(7) == 0;
        if (ago == 0 && k < 6) pending = k == 0 || k == 1 || k == 4;
        if (!pending) {
          db.sql()
              .update(
                  "INSERT INTO"
                      + " clinical_reviews(prediction_id,reviewer_id,disposition,notes,created_at)"
                      + " VALUES(?,?,?,?,?)",
                  prediction,
                  doctor,
                  band == 2 ? "FURTHER_ASSESSMENT" : "DISCHARGE_APPROVED",
                  "Simulated review. Care team discussed follow-up arrangements.",
                  at.plusSeconds(2));
          db.sql()
              .update(
                  """
                  UPDATE action_tasks SET status='COMPLETED',updated_at=? WHERE prediction_id=?
                  """,
                  at.plusSeconds(3),
                  prediction);
          if (ago < 5 && random.nextBoolean())
            db.sql()
                .update(
                    """
UPDATE action_tasks SET status='APPROVED',owner_id=?,due_at=? WHERE prediction_id=? AND rule_code='FOLLOW_UP'
""",
                    staff,
                    today.plusDays(random.nextInt(-1, 7)).toLocalDate(),
                    prediction);
        }
        if (ago >= 30) {
          boolean early = random.nextInt(9) == 0;
          db.sql()
              .update(
                  "INSERT INTO"
                      + " outcomes(encounter_id,early_readmission,observed_at,actor_id,created_at)"
                      + " VALUES(?,?,?,?,?)",
                  encounter,
                  early,
                  at.plusDays(early ? 14 : 30).toLocalDate(),
                  staff,
                  at.plusDays(early ? 14 : 30));
        }
      }
    }
    db.audit(doctor, "SYNTHETIC_SEED", 0);
  }
}
