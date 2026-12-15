package com.caresync;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.caresync.dto.Requests.PatientInput;
import com.caresync.repository.Store;
import com.caresync.service.Workflow;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@SpringBootTest(
    properties = {"care.demo=false", "care.threshold=.5", "care.medium=.3", "care.high=.7"})
@AutoConfigureMockMvc
class ApiTest {
  static final String password = UUID.randomUUID().toString();

  @DynamicPropertySource
  static void configure(DynamicPropertyRegistry r) {
    String url =
        System.getenv()
            .getOrDefault(
                "TEST_DB_URL",
                "jdbc:h2:mem:verify;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
    if (!url.startsWith("jdbc:h2:mem:") && !url.matches("jdbc:mysql://[^/]+/[^?]*_verify([?].*)?"))
      throw new IllegalArgumentException("Use an isolated database ending in _verify.");
    r.add("spring.datasource.url", () -> url);
    r.add("spring.datasource.username", () -> System.getenv().getOrDefault("TEST_DB_USER", "sa"));
    r.add("spring.datasource.password", () -> System.getenv().getOrDefault("TEST_DB_PASSWORD", ""));
    for (String role : List.of("DOCTOR", "STAFF", "ADMIN"))
      r.add(role + "_PASSWORD", () -> password);
  }

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired Workflow flow;
  @Autowired Store db;

  private String code() {
    return "T" + UUID.randomUUID().toString().substring(0, 10);
  }

  private MockHttpServletRequestBuilder body(MockHttpServletRequestBuilder request, Object data)
      throws Exception {
    return request
        .with(csrf())
        .contentType(MediaType.APPLICATION_JSON)
        .content(json.writeValueAsString(data));
  }

  private JsonNode result(MockHttpServletRequestBuilder builder) throws Exception {
    return json.readTree(
        mvc.perform(builder)
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString());
  }

  private long register(String code) throws Exception {
    return result(
            body(
                post("/api/patients"),
                new PatientInput(code, "Fiction Example", "[60-70)", "Female")))
        .get("id")
        .asLong();
  }

  private ObjectNode encounter(long patient) {
    var node = json.createObjectNode();
    return node.put("patientId", patient)
        .put("discharge", LocalDate.now(ZoneOffset.UTC).minusDays(40).toString())
        .put("urgent", false)
        .put("days", 7)
        .put("inpatient", 3)
        .put("emergency", 1)
        .put("outpatient", 0)
        .put("medications", 13)
        .put("diagnoses", 5)
        .put("labs", 36)
        .put("a1c", ">7")
        .put("glucose", "Norm")
        .put("insulin", "Steady")
        .put("change", "No")
        .put("diabetesMed", "Yes");
  }

  @Test
  void realSessionPasswordAndCsrf() throws Exception {
    mvc.perform(get("/api/analytics")).andExpect(status().isUnauthorized());
    mvc.perform(post("/api/auth/demo").param("role", "DOCTOR").with(csrf()))
        .andExpect(status().isUnauthorized());
    mvc.perform(
            post("/api/auth/login")
                .param("username", "doctor")
                .param("password", "wrong")
                .with(csrf()))
        .andExpect(status().isUnauthorized());
    // A reused MySQL verification schema keeps its previously generated user hash.
    db.sql()
        .update(
            "UPDATE users SET password_hash=? WHERE username='doctor'",
            new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder()
                .encode(password));
    var login =
        mvc.perform(
                post("/api/auth/login")
                    .param("username", "doctor")
                    .param("password", password)
                    .with(csrf()))
            .andExpect(status().isNoContent())
            .andReturn();
    var session = (MockHttpSession) login.getRequest().getSession(false);
    assertNotNull(session);
    mvc.perform(get("/api/auth/me").session(session))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.user_role").value("DOCTOR"));
    mvc.perform(post("/api/patients").session(session)).andExpect(status().isForbidden());
    mvc.perform(post("/api/auth/logout").session(session).with(csrf()))
        .andExpect(status().isNoContent());
    assertTrue(session.isInvalid());
  }

  @Test
  @WithMockUser(username = "doctor", roles = "DOCTOR")
  void completeWorkflowAndIdempotentPrediction() throws Exception {
    String key = code();
    long patient = register(key);
    var p = result(body(post("/api/assessments"), encounter(patient)));
    long id = p.get("id").asLong(), enc = p.get("encounter_id").asLong();
    assertEquals(.18857442, p.path("probability").asDouble(), 1e-7);
    assertEquals("LOW", p.get("risk").asText());
    assertEquals("NO", p.get("label").asText());
    assertTrue(p.get("disposition").isNull());
    assertEquals(3, p.get("tasks").size());
    assertEquals(11, p.path("guide").size());
    assertTrue(p.path("guide").get(1).path("instruction").asText().contains("Insulin"));
    assertEquals(
        id,
        result(post("/api/encounters/" + enc + "/predictions").with(csrf())).path("id").asLong());
    long task = p.get("tasks").get(0).get("id").asLong();
    String taskPath = "/api/tasks/" + task;
    mvc.perform(body(patch(taskPath), Map.of("status", "COMPLETED")))
        .andExpect(status().isBadRequest());
    mvc.perform(
            body(
                patch(taskPath),
                Map.of(
                    "status",
                    "APPROVED",
                    "dueAt",
                    LocalDate.now().plusDays(5),
                    "ownerId",
                    db.user("staff"))))
        .andExpect(status().isOk());
    mvc.perform(
            body(patch(taskPath).with(user("staff").roles("STAFF")), Map.of("status", "COMPLETED")))
        .andExpect(status().isOk());
    mvc.perform(body(patch(taskPath), Map.of("status", "DISMISSED")))
        .andExpect(status().isBadRequest());
    mvc.perform(
            body(
                post("/api/predictions/" + id + "/reviews"),
                Map.of("disposition", "FURTHER_ASSESSMENT", "notes", "Test <script>")))
        .andExpect(status().isOk());
    mvc.perform(
            body(
                post("/api/encounters/" + enc + "/outcomes"),
                Map.of("earlyReadmission", true, "observedAt", LocalDate.now())))
        .andExpect(status().isBadRequest());
    mvc.perform(
            body(
                post("/api/encounters/" + enc + "/outcomes"),
                Map.of("earlyReadmission", false, "observedAt", LocalDate.now())))
        .andExpect(status().isOk());
    var saved = result(get("/api/predictions/" + id));
    assertEquals("FURTHER_ASSESSMENT", saved.get("disposition").asText());
    assertTrue(
        saved.path("guide").get(0).path("instruction").asText().contains("still needs assessment"));
    assertEquals(p.get("probability"), saved.get("probability"));
    assertEquals("COMPLETED", saved.get("tasks").get(0).get("status").asText());
    assertFalse(saved.get("early_readmission").asBoolean());
    assertEquals(1, result(get("/api/patients/" + patient)).get("history").size());
    assertTrue(result(get("/api/analytics")).get("patients").asInt() >= 1);
    assertEquals(1, result(get("/api/predictions").param("size", "1")).get("items").size());
    assertTrue(result(get("/api/priorities")).size() <= 5);
    String csv =
        mvc.perform(get("/api/reports/risk.csv"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertTrue(csv.contains("FURTHER_ASSESSMENT"));
    assertFalse(csv.contains("<script>") || csv.contains("Fiction Example"));
    assertTrue(result(get("/api/audit")).get("total").asInt() > 0);
  }

  @Test
  @WithMockUser(username = "staff", roles = "STAFF")
  void staffCannotReviewApproveOrExport() throws Exception {
    mvc.perform(
            body(
                post("/api/predictions/1/reviews"),
                Map.of("disposition", "OTHER", "notes", "Test")))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/reports/risk.csv")).andExpect(status().isForbidden());
    mvc.perform(get("/api/audit")).andExpect(status().isForbidden());
    var prediction = result(body(post("/api/assessments"), encounter(register(code()))));
    var task = prediction.get("tasks").get(0).get("id");
    mvc.perform(body(patch("/api/tasks/" + task), Map.of("status", "APPROVED")))
        .andExpect(status().isForbidden());
    mvc.perform(body(patch("/api/tasks/" + task), Map.of("ownerId", db.user("doctor"))))
        .andExpect(status().isForbidden());
  }

  @Test
  @WithMockUser(username = "admin", roles = "ADMIN")
  void adminCannotMakeClinicalDecisions() throws Exception {
    mvc.perform(
            body(
                post("/api/predictions/1/reviews"),
                Map.of("disposition", "OTHER", "notes", "Test")))
        .andExpect(status().isForbidden());
    mvc.perform(body(post("/api/assessments"), encounter(1))).andExpect(status().isForbidden());
    mvc.perform(get("/api/audit")).andExpect(status().isOk());
  }

  @Test
  @WithMockUser(username = "doctor", roles = "DOCTOR")
  void invalidMissingAndUrgentNeverScore() throws Exception {
    long id = register(code());
    var missing = encounter(id);
    missing.remove("days");
    for (var v :
        List.of(
            missing,
            encounter(id).put("urgent", true),
            encounter(id).put("a1c", "7.2"),
            encounter(id).put("labs", -1),
            encounter(id).put("days", 2.5),
            encounter(id).put("days", 15)))
      mvc.perform(body(post("/api/assessments"), v)).andExpect(status().isBadRequest());
    assertEquals(0, db.count("SELECT COUNT(*) FROM encounters WHERE patient_id=?", id));
  }

  @Test
  @WithMockUser(username = "doctor", roles = "DOCTOR")
  void boundSearchAndUpdates() throws Exception {
    String key = code();
    long patient = register(key);
    assertEquals(0, result(get("/api/patients").param("q", "%' OR 1=1 --")).get("total").asInt());
    assertEquals(1, result(get("/api/patients").param("q", key)).get("total").asInt());
    mvc.perform(
            body(
                put("/api/patients/" + patient),
                new PatientInput(key, "Updated Name", "[30-40)", "Male")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("Updated Name"));
  }

  @Test
  void rollsBackOnInvalidForeignKey() {
    String key = code();
    assertThrows(
        DataIntegrityViolationException.class,
        () -> flow.savePatient(null, new PatientInput(key, "Test", "[20-30)", "Female"), -1));
    assertEquals(
        0,
        db.count(
            "SELECT COUNT(*) FROM patients WHERE patient_code=?", key.toUpperCase(Locale.ROOT)));
  }

  @Test
  void signupNeedsApproval() throws Exception {
    var name = code().replace("-", "").toLowerCase(Locale.ROOT);
    var data =
        new HashMap<String, String>(
            Map.of(
                "username",
                name,
                "password",
                password,
                "fullName",
                "Demo Person",
                "role",
                "ADMIN",
                "email",
                "demo@example.org",
                "phone",
                "0123456789"));
    mvc.perform(body(post("/api/auth/signup"), data)).andExpect(status().isBadRequest());
    data.put("role", "STAFF");
    mvc.perform(
            post("/api/auth/signup")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(data)))
        .andExpect(status().isForbidden());
    assertTrue(result(body(post("/api/auth/signup"), data)).get("pending").asBoolean());
    mvc.perform(body(post("/api/auth/signup"), data)).andExpect(status().isBadRequest());
    mvc.perform(
            post("/api/auth/login")
                .with(csrf())
                .param("username", name)
                .param("password", password))
        .andExpect(status().isUnauthorized());
    long id = db.count("SELECT id FROM users WHERE username=?", name);
    String url = "/api/auth/requests/" + id + "/approve";
    mvc.perform(post(url).with(csrf()).with(user("doctor").roles("DOCTOR")))
        .andExpect(status().isForbidden());
    mvc.perform(post(url).with(csrf()).with(user("admin").roles("ADMIN")))
        .andExpect(status().isOk());
    mvc.perform(
            post("/api/auth/login")
                .with(csrf())
                .param("username", name)
                .param("password", password))
        .andExpect(status().isNoContent());
  }
}
