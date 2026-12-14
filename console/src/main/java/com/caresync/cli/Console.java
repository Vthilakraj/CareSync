package com.caresync.cli;

import com.fasterxml.jackson.databind.JsonNode;
import java.io.*;
import java.time.*;
import java.util.*;

public class Console {
  private final Client client;
  private final Scanner input = new Scanner(System.in);
  private final java.io.Console terminal = System.console();
  private JsonNode user;

  private Console(String base) {
    client = new Client(base);
  }

  public static void main(String[] args) throws Exception {
    var console =
        new Console(System.getenv().getOrDefault("CARESYNC_URL", "http://localhost:8080"));
    console.run();
  }

  private static void out(String s) {
    System.out.println(s);
  }

  private String ask(String label) {
    System.out.print(label + " > ");
    System.out.flush();
    String result =
        terminal == null ? (input.hasNextLine() ? input.nextLine() : null) : terminal.readLine();
    if (result == null) throw new NoSuchElementException();
    return result.strip();
  }

  private long id(String label) {
    return Long.parseLong(ask(label + " ID"));
  }

  private String date(String label) {
    String s = ask(label + " [YYYY-MM-DD, blank for today UTC]");
    return (s.isEmpty() ? LocalDate.now(ZoneOffset.UTC) : LocalDate.parse(s)).toString();
  }

  private void login() throws Exception {
    boolean demo = client.refresh().path("demo").asBoolean();
    String name = ask(demo ? "Username or demo role DOCTOR / STAFF / ADMIN" : "Username");
    if (demo && Set.of("DOCTOR", "STAFF", "ADMIN").contains(name.toUpperCase(Locale.ROOT))) {
      user = client.demo(name.toUpperCase(Locale.ROOT));
    } else {
      String password =
          terminal == null
              ? ask("Password (visible on this input stream)")
              : new String(terminal.readPassword("Password > "));
      user = client.login(name, password);
    }
    out(
        "Signed in as "
            + user.path("display_name").asText()
            + " · "
            + user.path("user_role").asText());
  }

  private void patients(boolean edit) throws Exception {
    long key = edit ? id("Patient record") : 0;
    var p =
        Map.of(
            "code",
            ask("Patient code"),
            "name",
            ask("Fictional name"),
            "age",
            ask("Age group, e.g. [60-70)"),
            "gender",
            ask("Recorded gender Female / Male"));
    var result = edit ? client.send("PUT", "patients/" + key, p) : client.post("patients", p);
    out("Saved patient ID " + result.path("id") + " · " + result.path("code").asText());
  }

  private void search() throws Exception {
    String q = ask("Name or code prefix");
    var list = client.get("patients?q=" + Client.encode(q) + "&size=30");
    for (var p : list.path("items"))
      out(
          p.path("id")
              + "  "
              + p.path("patient_code").asText()
              + "  "
              + p.path("name").asText()
              + "  "
              + p.path("age_group").asText()
              + "  Latest assessment "
              + p.path("prediction_id").asText("—"));
    out(list.path("total") + " match(es), first 30 shown.");
  }

  private void encounter() throws Exception {
    String urgent = ask("New urgent symptoms? yes / no");
    if (!urgent.equalsIgnoreCase("no")) {
      out("No score. Urgent symptoms require immediate clinical assessment under local protocol.");
      return;
    }
    Map<String, Object> e = new LinkedHashMap<>();
    e.put("urgent", false);
    e.put("patientId", id("Patient record"));
    e.put("discharge", date("Discharge"));
    for (String key :
        List.of("days", "inpatient", "emergency", "outpatient", "medications", "diagnoses", "labs"))
      e.put(key, Integer.valueOf(ask(key + " count")));
    e.put("a1c", ask("HbA1c None / Norm / >7 / >8"));
    e.put("glucose", ask("Glucose None / Norm / >200 / >300"));
    e.put("insulin", ask("Insulin No / Steady / Up / Down"));
    e.put("change", ask("Medication change Ch / No"));
    e.put("diabetesMed", ask("Diabetes medication Yes / No"));
    out("Saved encounter ID " + client.post("encounters", e).path("id"));
  }

  private void show(JsonNode p) {
    System.out.printf(
        Locale.ROOT,
        "Assessment %d | %s | %.1f%% | %s | Predicted <30 days %s | %s | %s%n",
        p.path("id").asLong(),
        p.path("patient_code").asText(),
        100 * p.path("probability").asDouble(),
        p.path("risk").asText(),
        p.path("label").asText(),
        p.path("model_version").asText(),
        p.path("mode").asText());
    out("Clinical decision · " + p.path("disposition").asText("PENDING"));
    out("Patient guide · Discuss these educational suggestions with the clinician.");
    for (var tip : p.path("guide")) {
      out("  " + tip.path("title").asText() + " — " + tip.path("instruction").asText());
    }
    out("Clinical action plan");
    for (var t : p.path("tasks")) task(t);
    if (p.hasNonNull("observed_at"))
      out(
          "Early return observed · "
              + p.get("early_readmission")
              + " on "
              + p.get("observed_at").asText());
  }

  private void task(JsonNode t) {
    out(
        "Task "
            + t.path("id")
            + " | "
            + t.path("title").asText()
            + " | "
            + t.path("status").asText()
            + " | "
            + t.path("display_name").asText()
            + " | Due "
            + t.path("due_at").asText("unscheduled"));
    out("  " + t.path("reason").asText());
  }

  private void review() throws Exception {
    long id = id("Assessment");
    client.post(
        "predictions/" + id + "/reviews",
        Map.of(
            "disposition",
            ask("DISCHARGE_APPROVED / FURTHER_ASSESSMENT / ADMISSION_CONSIDERED / OTHER"),
            "notes",
            ask("Review notes")));
    out("Review saved.");
  }

  private void follow() throws Exception {
    for (var t : client.get("tasks?rule=FOLLOW_UP&status=OPEN").path("items")) {
      out(t.path("patient_code").asText() + " · Assessment " + t.path("prediction_id"));
      task(t);
    }
    String key = ask("Task ID to update or blank to return");
    if (key.isBlank()) return;
    String status = ask("APPROVED / COMPLETED / DISMISSED / SCHEDULE");
    Map<String, Object> patch = new LinkedHashMap<>();
    if (status.equals("SCHEDULE")) {
      for (var u : client.get("owners")) out(u.path("id") + " " + u.path("display_name").asText());
      patch.put("ownerId", id("Owner"));
      patch.put("dueAt", date("Due date"));
    } else patch.put("status", status);
    client.send("PATCH", "tasks/" + Long.parseLong(key), patch);
    out("Task updated.");
  }

  private void analytics() throws Exception {
    var d = client.get("analytics");
    out(
        "Patients "
            + d.path("patients")
            + " | Open tasks "
            + d.path("open")
            + " | Pending reviews "
            + d.path("pending"));
    out("Date         Total  Low  Medium  High");
    for (var row : d.path("series"))
      if (row.path("day_key").asText().compareTo(d.path("from").asText()) >= 0)
        System.out.printf(
            "%s %5d %5d %5d %5d%n",
            row.path("day_key").asText(),
            row.path("total").asInt(),
            row.path("low_count").asInt(),
            row.path("medium_count").asInt(),
            row.path("high_count").asInt());
  }

  private void run() throws Exception {
    out("CARESYNC | Diabetes readmission | Academic demo, fictional records only");
    out("Scores do not determine admission or treatment.");
    try {
      while (true) {
        out(
            """
            1 Login    2 Register     3 Search      4 Record encounter
            5 Predict  6 Action plan  7 Doctor review  8 Follow-up
            9 Analytics  10 Outcome  11 Edit patient  12 Logout   0 Exit\
            """);
        String choice = ask("Choose");
        if (choice.equals("0")) break;
        if (user == null && !choice.equals("1")) {
          out("Sign in first.");
          continue;
        }
        try {
          switch (choice) {
            case "1" -> login();
            case "2" -> patients(false);
            case "3" -> search();
            case "4" -> encounter();
            case "5" -> show(client.post("encounters/" + id("Encounter") + "/predictions", null));
            case "6" -> show(client.get("predictions/" + id("Assessment")));
            case "7" -> review();
            case "8" -> follow();
            case "9" -> analytics();
            case "10" -> {
              long id = id("Encounter");
              String value = ask("Observed return within 30 days? yes / no");
              if (!Set.of("yes", "no").contains(value))
                throw new IllegalArgumentException("Type yes or no.");
              client.post(
                  "encounters/" + id + "/outcomes",
                  Map.of(
                      "earlyReadmission", value.equals("yes"), "observedAt", date("Observation")));
              out("Outcome recorded.");
            }
            case "11" -> patients(true);
            case "12" -> {
              client.post("auth/logout", null);
              user = null;
              out("Signed out.");
            }
            default -> out("Choose a listed option.");
          }
        } catch (IOException | IllegalArgumentException | DateTimeException err) {
          out("Request failed. " + err.getMessage());
        }
      }
    } catch (NoSuchElementException end) {
      out("End of input.");
    } finally {
      if (user != null) client.post("auth/logout", null);
    }
  }
}
