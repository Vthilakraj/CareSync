package com.caresync.controller;

import com.caresync.exception.Problem;
import com.caresync.repository.Store;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class SignupController {
  private final Store db;
  private final PasswordEncoder encoder;
  private final boolean demo;

  public SignupController(Store db, PasswordEncoder encoder, @Value("${care.demo}") boolean demo) {
    this.db = db;
    this.encoder = encoder;
    this.demo = demo;
  }

  public record Signup(
      @NotBlank @Pattern(regexp = "[A-Za-z0-9_]{4,30}") String username,
      @NotBlank @Size(min = 2, max = 80) @Pattern(regexp = "[\\p{L}][\\p{L} .’'-]*")
          String fullName,
      @NotBlank @Email @Size(max = 254) String email,
      @NotBlank @Pattern(regexp = "[0-9]{10}") String phone,
      @NotBlank @Pattern(regexp = "DOCTOR|STAFF") String role,
      @NotBlank @Size(min = 12, max = 72) String password) {}

  @PostMapping("/signup")
  @Transactional
  public Map<String, Boolean> signup(@Valid @RequestBody Signup s) {
    String name = s.username.toLowerCase(Locale.ROOT);
    if (Set.of("admin", "doctor", "staff", "nivas").contains(name))
      throw new Problem("Choose another username.");
    if (s.password.getBytes(StandardCharsets.UTF_8).length > 72)
      throw new Problem("Password exceeds 72 UTF-8 bytes.");
    if (!demo
        && db.count("SELECT COUNT(*) FROM users WHERE enabled=TRUE AND user_role='ADMIN'") == 0)
      throw new Problem("An administrator must be configured before signup.");
    try {
      db.insert(
          "INSERT INTO"
              + " users(username,display_name,password_hash,user_role,enabled,signup_pending,email,phone)"
              + " VALUES(?,?,?,?,?,?,?,?)",
          demo ? "demo-join-" + name : name,
          s.fullName.strip(),
          encoder.encode(s.password),
          s.role,
          demo,
          !demo,
          s.email,
          s.phone);
    } catch (DuplicateKeyException ex) {
      throw new Problem("Choose another username.");
    }
    return Map.of("pending", !demo);
  }

  @GetMapping("/requests")
  @PreAuthorize("hasRole('ADMIN')")
  public List<?> requests() {
    return db.sql()
        .queryForList(
            "SELECT id,display_name,username,email,phone,user_role FROM users WHERE"
                + " signup_pending=TRUE ORDER BY id LIMIT 50");
  }

  @PostMapping("/requests/{id}/{decision}")
  @PreAuthorize("hasRole('ADMIN')")
  @Transactional
  public void decide(@PathVariable long id, @PathVariable String decision, Principal user) {
    boolean approve = decision.equals("approve");
    if (!approve && !decision.equals("reject")) throw new Problem("Invalid decision.");
    String sql =
        approve ? "UPDATE users SET enabled=TRUE,signup_pending=FALSE" : "DELETE FROM users";
    if (db.sql().update(sql + " WHERE id=? AND signup_pending=TRUE AND enabled=FALSE", id) != 1)
      throw new Problem("Request no longer pending.");
    db.audit(db.user(user.getName()), approve ? "SIGNUP_APPROVED" : "SIGNUP_REJECTED", id);
  }
}
