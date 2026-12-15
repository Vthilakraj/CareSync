# Installation and configuration

## Prerequisites

Use a **JDK 21** with both `java` and `javac` on PATH. Maven Wrapper is included. Git is needed to clone. The server package includes the browser client, fonts, icons, charts and model. Node and Python are optional development tools.

In PowerShell, run these checks from the repository root.

```powershell
java -version
javac -version
.\mvnw.cmd -v
.\mvnw.cmd clean verify
```

Both Java tools should report 21. Maven should end with `BUILD SUCCESS` and produce `server\target\server-1.0.0.jar`. If the wrapper selects another Java version, set `JAVA_HOME` to your JDK directory and reopen the terminal. The [README](../README.md) has the two-terminal quick start.

## Signing in

The web interface starts on **Login**. For a fictional demo choose **Fill demo credentials** and then **Login to dashboard**. The demo username is `nivas` and the demo password is `CareSync@123`. These values only select the existing simulated doctor role in demo mode. A demo session can switch roles in the profile menu.

**Sign Up** accepts a fictional name, email, ten-digit phone number, username, requested role and password. Choose a temporary password of at least 12 characters and no more than 72 UTF-8 bytes. The standalone public HTML keeps a salted password verifier in tab storage until the UTC day changes or the tab closes. If storage is blocked, the account lasts until reload. Never reuse a real password.

On the Java server, the database stores a BCrypt password hash and the submitted profile details. H2 resets on restart. A configured MySQL server keeps the data. Demo registrations are enabled immediately and stored under the internal prefix `demo-join-`. In a Java demo, enter that prefix before a registered username at the console password prompt. Use the plain username on the website. Outside demo mode, both clients use the approved username with no prefix.

## Persistent MySQL

Use MySQL 8.4. Create a separate empty schema for this project. In a local administrative MySQL session execute the following statements. MySQL returns a one-time generated password. Store it in a password manager.

```sql
CREATE DATABASE caresync CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'caresync_app'@'localhost' IDENTIFIED BY RANDOM PASSWORD;
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES
  ON caresync.* TO 'caresync_app'@'localhost';
```

The schema grants support Flyway migrations. A managed deployment can run migrations with a separate identity and restrict the runtime user to the necessary data operations.

In the first PowerShell terminal, supply secrets through prompts.

```powershell
$env:DB_URL="jdbc:mysql://localhost:3306/caresync?connectionTimeZone=UTC"
$env:DB_USER="caresync_app"
$env:DB_PASSWORD=[System.Net.NetworkCredential]::new("",(Read-Host "MySQL password" -AsSecureString)).Password
$env:DEMO="true"
java -jar .\server\target\server-1.0.0.jar
```

The first launch applies three migrations and generates fictional data. Wait for `Started CareSync`. Refreshing or restarting with the same database preserves changes. Use a fresh database if you want to repeat the original demonstration. The optional command `.\mvnw.cmd -pl server spring-boot:run` uses the same environment variables.

## Console

In a second PowerShell window from the project root run the following commands.

```powershell
$env:CARESYNC_URL="http://localhost:8080"
.\mvnw.cmd -pl console compile exec:java
```

Choose `1` and enter a demo role. Use the numbered menu to register, search, record an encounter, predict, review, follow up, check analytics, record an outcome or edit a patient. Search shows the database ID next to each patient code. Prediction uses the encounter ID. Action plans and reviews use the prediction ID. The console has no database access. For password login use a private interactive terminal. Some Maven environments expose typed characters when a system console is unavailable.

## Password-based access

Use a separate database. Choose this mode **before its first launch**. Provide unique passwords of at least 12 characters and at most 72 UTF-8 bytes. The literal usernames are `doctor`, `staff` and `admin`. Only configured users are created.

```powershell
$env:DEMO="false"
$env:DOCTOR_PASSWORD=[System.Net.NetworkCredential]::new("",(Read-Host "Doctor password" -AsSecureString)).Password
$env:STAFF_PASSWORD=[System.Net.NetworkCredential]::new("",(Read-Host "Staff password" -AsSecureString)).Password
$env:ADMIN_PASSWORD=[System.Net.NetworkCredential]::new("",(Read-Host "Admin password" -AsSecureString)).Password
java -jar .\server\target\server-1.0.0.jar
```

These variables bootstrap new accounts. Existing hashes are preserved. Passwords are BCrypt-hashed. The role selector is unavailable in this mode. To accept registrations, configure an administrator. New Doctor and Care staff accounts remain disabled until an administrator verifies the identity and requested role in the profile menu under **Account requests**. Rejection deletes the pending request. Password rotation requires separate administration. The password help dialog provides instructions only.

| Operation | Doctor | Staff | Admin |
| --- | :---: | :---: | :---: |
| View patient records, estimates, plans and aggregate reports | Yes | Yes | Yes |
| Register or edit, create encounters, score, record outcomes | Yes | Yes | — |
| Approve, dismiss, assign, set due dates or record clinical review | Yes | — | — |
| Complete approved tasks | Yes | Yes | — |
| Export CSV or read audit log | Yes | — | Yes |

## Configuration reference

[.env.example](../.env.example) lists the variables. Spring reads the process environment. A .env file is a reference and is not loaded automatically.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DEMO` | false | Seed synthetic records and enable passwordless demo roles |
| `DB_URL`, `DB_USER`, `DB_PASSWORD` | Temporary H2, sa, blank | MySQL JDBC connection and credentials |
| `BIND`, `PORT` | 127.0.0.1, 8080 | Web listener |
| `COOKIE_SECURE` | false | Set true behind an HTTPS endpoint |
| `CARESYNC_URL` | http://localhost:8080 | Console and browser test base URL |
| `MEDIUM_THRESHOLD`, `HIGH_THRESHOLD` | 0.30, 0.70 | Inclusive risk band boundaries |
| `DECISION_THRESHOLD` | 0.50 | Inclusive YES boundary. Use 0.13 to reproduce the validation-selected setting for new scores |

Use `BIND=0.0.0.0` only behind an appropriate access boundary. Limit ingress, terminate HTTPS at a trusted proxy, set `COOKIE_SECURE=true` and use verified TLS for remote MySQL. A demo session times out after 45 minutes of inactivity. With a nonlocal URL the console requires HTTPS.

## Troubleshooting

- A request denied after a session timeout needs a fresh login and CSRF token. Reload the page or log in again from the console.
- If the service starts on another port, set `CARESYNC_URL` to that port in the console terminal.
- A message about a separate demo database means account types would be mixed. Point the service at a fresh demonstration schema.
- Old demo activity can fall outside the dashboard period. Select a suitable date range in Reports or add a fresh fictional encounter.
- If Flyway reports that MySQL 8.4 is newer than its tested range, inspect migration results. Both migrations and integration tests completed on MySQL 8.4 in the verification environment.
