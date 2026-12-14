package com.caresync.repository;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class Store {
  private final JdbcTemplate sql;

  public JdbcTemplate sql() {
    return sql;
  }

  public Store(JdbcTemplate sql) {
    this.sql = sql;
  }

  public long insert(String query, Object... args) {
    var keys = new GeneratedKeyHolder();
    sql.update(
        c -> {
          var ps = c.prepareStatement(query, new String[] {"id"});
          for (int i = 0; i < args.length; i++) ps.setObject(i + 1, args[i]);
          return ps;
        },
        keys);
    return Objects.requireNonNull(keys.getKey()).longValue();
  }

  public long count(String query, Object... args) {
    return Objects.requireNonNull(sql.queryForObject(query, Long.class, args));
  }

  public long user(String username) {
    return count("SELECT id FROM users WHERE username=? AND enabled=TRUE", username);
  }

  public void audit(long actor, String event, long target) {
    sql.update(
        "INSERT INTO audit_events(actor_id,event_action,target_id,created_at) VALUES(?,?,?,?)",
        actor,
        event,
        target,
        LocalDateTime.now(ZoneOffset.UTC));
  }

  public static void validatePage(int page, int size) {
    if (page < 0 || page > 100000 || size < 1 || size > 100)
      throw new com.caresync.exception.Problem("Invalid page or size.");
  }

  public Map<String, Object> page(
      String select, String from, String order, int page, int size, Object... params) {
    validatePage(page, size);
    Object[] args = Arrays.copyOf(params, params.length + 2);
    args[params.length] = size;
    args[params.length + 1] = size * page;
    return Map.of(
        "items",
        sql.queryForList(select + from + order + " LIMIT ? OFFSET ?", args),
        "total",
        count("SELECT COUNT(*) " + from, params),
        "page",
        page,
        "size",
        size);
  }
}
