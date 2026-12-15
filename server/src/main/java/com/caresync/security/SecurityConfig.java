package com.caresync.security;

import com.caresync.repository.Store;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.context.annotation.*;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {
  @Bean
  BCryptPasswordEncoder encoder() {
    return new BCryptPasswordEncoder(11);
  }

  @Bean
  HttpSessionSecurityContextRepository contexts() {
    return new HttpSessionSecurityContextRepository();
  }

  @Bean
  UserDetailsService users(Store db) {
    return username ->
        db
            .sql()
            .query(
                "SELECT * FROM users WHERE username=? AND enabled=TRUE",
                (r, n) ->
                    User.withUsername(r.getString("username"))
                        .password(r.getString("password_hash"))
                        .roles(r.getString("user_role"))
                        .build(),
                username)
            .stream()
            .findFirst()
            .orElseThrow(() -> new UsernameNotFoundException("Unknown account"));
  }

  private static void failure(HttpServletResponse res, int code, String message)
      throws IOException {
    res.setStatus(code);
    res.setContentType("application/json");
    res.getWriter().print("{\"error\":\"" + message + "\"}");
  }

  @Bean
  SecurityFilterChain security(
      HttpSecurity http, HttpSessionSecurityContextRepository contexts, Store db) throws Exception {
    return http.securityContext(c -> c.securityContextRepository(contexts))
        .authorizeHttpRequests(
            a ->
                a.requestMatchers(
                        "/api/csrf", "/api/auth/login", "/api/auth/demo", "/api/auth/signup")
                    .permitAll()
                    .requestMatchers("/api/**")
                    .authenticated()
                    .anyRequest()
                    .permitAll())
        .headers(
            h ->
                h.contentSecurityPolicy(
                    p ->
                        p.policyDirectives(
                            "default-src 'self'; img-src 'self' data:; style-src 'self'"
                                + " 'unsafe-inline'; object-src 'none'; base-uri 'none';"
                                + " form-action 'self'")))
        .requestCache(c -> c.disable())
        .exceptionHandling(
            e ->
                e.authenticationEntryPoint(
                        (req, res, x) -> failure(res, 401, "Sign in to continue."))
                    .accessDeniedHandler(
                        (req, res, x) ->
                            failure(
                                res,
                                403,
                                "Action denied. Check your role or refresh the session.")))
        .formLogin(
            f ->
                f.loginProcessingUrl("/api/auth/login")
                    .successHandler(
                        (req, res, auth) -> {
                          long id = db.user(auth.getName());
                          db.audit(id, "LOGIN", id);
                          res.setStatus(204);
                        })
                    .failureHandler(
                        (req, res, x) -> failure(res, 401, "Incorrect username or password.")))
        .logout(
            l ->
                l.logoutUrl("/api/auth/logout")
                    .deleteCookies("JSESSIONID")
                    .logoutSuccessHandler((req, res, auth) -> res.setStatus(204)))
        .build();
  }
}
