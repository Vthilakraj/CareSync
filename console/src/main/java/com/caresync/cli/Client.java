package com.caresync.cli;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.NullNode;
import java.io.IOException;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Set;

/** A cookie jar per console process. No database credentials or scoring code. */
public final class Client {
  private final ObjectMapper json = new ObjectMapper();
  private final String base;
  private final HttpClient http =
      HttpClient.newBuilder()
          .connectTimeout(Duration.ofSeconds(8))
          .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ORIGINAL_SERVER))
          .build();
  private JsonNode csrf;

  public Client(String base) {
    URI uri = URI.create(base);
    if (!"https".equals(uri.getScheme())
        && !("http".equals(uri.getScheme())
            && Set.of("localhost", "127.0.0.1", "[::1]").contains(uri.getHost())))
      throw new IllegalArgumentException("Use HTTPS outside localhost.");
    this.base = base.replaceAll("/+$", "") + "/api/";
  }

  public static String encode(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8);
  }

  public JsonNode refresh() throws IOException, InterruptedException {
    return csrf = get("csrf");
  }

  public JsonNode login(String user, String password) throws IOException, InterruptedException {
    refresh();
    send("POST", "auth/login", "username=" + encode(user) + "&password=" + encode(password));
    refresh();
    return get("auth/me");
  }

  public JsonNode demo(String role) throws IOException, InterruptedException {
    if (!refresh().path("demo").asBoolean()) throw new IOException("Demo is disabled.");
    send("POST", "auth/demo?role=" + encode(role), null);
    refresh();
    return get("auth/me");
  }

  public JsonNode get(String path) throws IOException, InterruptedException {
    return send("GET", path, null);
  }

  public JsonNode post(String path, Object data) throws IOException, InterruptedException {
    return send("POST", path, data);
  }

  public JsonNode send(String verb, String path, Object data)
      throws IOException, InterruptedException {
    var request =
        HttpRequest.newBuilder(URI.create(base + path))
            .timeout(Duration.ofSeconds(20))
            .header("Accept", "application/json");
    if (!verb.equals("GET")) {
      if (csrf == null) refresh();
      request.header(csrf.get("header").asText(), csrf.get("token").asText());
    }
    String body = data instanceof String s ? s : json.writeValueAsString(data);
    if (data != null)
      request.header(
          "Content-Type",
          data instanceof String ? "application/x-www-form-urlencoded" : "application/json");
    request.method(
        verb,
        data == null
            ? HttpRequest.BodyPublishers.noBody()
            : HttpRequest.BodyPublishers.ofString(body));
    var res = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    JsonNode result = res.body().isBlank() ? NullNode.getInstance() : json.readTree(res.body());
    if (res.statusCode() / 100 != 2)
      throw new IOException(result.path("error").asText("HTTP " + res.statusCode()));
    return result;
  }
}
