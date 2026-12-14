package com.caresync.controller;

import com.caresync.prediction.RiskPolicy;
import com.caresync.repository.Store;
import jakarta.servlet.http.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class SessionController {
  private final Store db;
  private final boolean demo;
  private final UserDetailsService users;
  private final HttpSessionSecurityContextRepository contexts;
  private final RiskPolicy policy;

  public SessionController(
      Store db,
      @Value("${care.demo}") boolean demo,
      UserDetailsService users,
      HttpSessionSecurityContextRepository contexts,
      RiskPolicy policy) {
    this.db = db;
    this.demo = demo;
    this.users = users;
    this.contexts = contexts;
    this.policy = policy;
  }

  @GetMapping("/csrf")
  Map<String, Object> csrf(CsrfToken token, Authentication auth) {
    return Map.of(
        "token",
        token.getToken(),
        "header",
        token.getHeaderName(),
        "demo",
        demo,
        "authenticated",
        auth != null);
  }

  @PostMapping("/auth/demo")
  void loginDemo(@RequestParam String role, HttpServletRequest req, HttpServletResponse res) {
    if (!demo || !Set.of("DOCTOR", "STAFF", "ADMIN").contains(role))
      throw new AccessDeniedException("Demo unavailable");
    var user = users.loadUserByUsername("demo-" + role.toLowerCase(Locale.ROOT));
    var auth = UsernamePasswordAuthenticationToken.authenticated(user, null, user.getAuthorities());
    auth.eraseCredentials();
    req.getSession().invalidate();
    var context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(auth);
    SecurityContextHolder.setContext(context);
    contexts.saveContext(context, req, res);
    long id = db.user(auth.getName());
    db.audit(id, "DEMO_LOGIN", id);
  }

  @GetMapping("/auth/me")
  Map<String, Object> me(Authentication auth) {
    var row =
        db.sql()
            .queryForMap(
                "SELECT id,username,display_name,user_role FROM users WHERE username=?",
                auth.getName());
    row.put("demo", demo);
    row.put("policy", policy);
    return row;
  }

  @GetMapping("/owners")
  List<?> owners() {
    return db.sql()
        .queryForList(
            "SELECT id,display_name,user_role FROM users WHERE enabled=TRUE AND user_role<>'ADMIN'"
                + " ORDER BY id");
  }
}
