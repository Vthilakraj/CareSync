# Verification guide

Run tests from the repository root. Use a disposable database for integration or browser tests. Tests write fictional records. The browser and Postman walkthroughs require the original demo threshold settings.

## Java tests

```powershell
.\mvnw.cmd clean verify
```

On macOS or Linux run `./mvnw clean verify`. Expect 14 passing JUnit tests in the server module, including six model and reporting tests and eight database and API tests. The tests use a fresh H2 database by default. Surefire reports go to `server/target/surefire-reports`.

| Check | Expected result |
| --- | --- |
| Reference probabilities | Four synthetic Python cases match Java within 10⁻¹² |
| Score boundaries | Stable sigmoid, inclusive labels, independent risk bands |
| Input handling | Invalid, missing, fractional or urgent submissions store no encounter |
| Workflow | One prediction per encounter, rule-specific tasks, independent decision and outcome |
| Patient guide | Eleven topics appear. A clinician review changes the next step while the probability stays fixed |
| Integrity | An invalid audit actor rolls the related patient insert back |
| Access | Password session, disabled demo login, logout, CSRF protection and denied role actions |
| Reports | Patient names and free-text notes are absent from the CSV |
| Search | Bound inputs, literal wildcard handling and successful edits |

To run the same tests on MySQL, create an **isolated disposable schema ending in `_verify`** with its own credentials and the schema grants described in [setup](SETUP.md). Tests overwrite the verification doctor's password hash and retain test records. The test configuration rejects MySQL schema names without that suffix.

```powershell
$env:TEST_DB_URL="jdbc:mysql://localhost:3306/caresync_verify?connectionTimeZone=UTC"
$env:TEST_DB_USER="caresync_verify_app"
$env:TEST_DB_PASSWORD=[System.Net.NetworkCredential]::new("",(Read-Host "Test database password" -AsSecureString)).Password
.\mvnw.cmd test
```

## Browser and console together

Launch a separate `DEMO=true` instance as shown in the [README](../README.md). The following optional checks need a recent Node.js installation and Chromium. Run them in another terminal. The test sends the console menu choices through standard input.

```powershell
npm install --no-save --package-lock=false playwright
npx playwright install chromium
$env:CARESYNC_URL="http://localhost:8080"
$env:CHECK_CONSOLE="1"
node tests/browser.cjs
```

On Linux the last two commands can be combined as `CARESYNC_URL=http://localhost:8080 CHECK_CONSOLE=1 node tests/browser.cjs`. To use your existing Chromium installation set `CHROMIUM_PATH` to the browser executable. Optional `CAPTURES` sets a directory for screenshots. This test uses a new fictional patient code on each run.

The browser checks signup, mismatched passwords, registered account login, logout and the sample doctor login. It checks the dashboard at 320, 375, 390, 768, 1024, 1280 and 1440 pixels. It changes the chart range, filters a series, paginates patients, registers and edits a record, checks urgent input handling, scores an encounter, schedules and completes a task, submits a review, records a follow-up outcome, downloads CSV, views audit history, switches roles and logs out. With `CHECK_CONSOLE=1`, the Java console must find the same code, probability, label, completed task, decision and outcome.

The browser test also asks about meals, the displayed risk score, a dose change and urgent symptoms. It checks text escaping, the assistant at phone width, all eleven printable sections and the refreshed instruction after a review. With `CAPTURES` set, the test saves an A4 PDF and screenshots. The console check looks for the same updated next step.

## API

Import [CareSync.postman_collection.json](CareSync.postman_collection.json) into Postman. Set `baseUrl` to the isolated demo instance with no trailing slash. Keep cookies enabled and run in order. The collection gets the CSRF token again after authentication and captures generated record IDs. The sequence is also runnable with Newman.

```powershell
npx --yes newman@6.2.1 run docs/CareSync.postman_collection.json --env-var "baseUrl=http://localhost:8080"
```

## Recorded verification

- Java 21 and Maven 3.9.11 on Linux completed the clean build. All 14 tests passed on H2 and MySQL 8.4.
- Chromium and the Java console returned **18.9%, LOW, NO** for the same synthetic case. Both reflected the completed education task, further-assessment decision and negative outcome. The end-to-end check passed on both storage options.
- Newman ran 17 requests and 18 assertions with zero failures.
- Three Flyway migrations completed. The bundled Flyway build warns that MySQL 8.4 is newer than its tested version range.
- Windows PowerShell instructions are provided for reproduction. The verification host ran Linux.

### Local response-time sample

A single HTTP client reused an authenticated session over loopback on the same Linux machine as the server and MySQL. The test database contained about 1,044 synthetic assessments. Each endpoint received five warm-up requests and 20 measured sequential requests. Times below include HTTP and database work. The 95th percentile is the 19th sorted measurement. These figures are a small development check. They exclude browser rendering, public network transit and concurrent users.

| Endpoint | Median | 95th percentile |
| --- | ---: | ---: |
| Patient prefix search, first 12 records | 13.1 ms | 23.8 ms |
| Six recent assessments | 10.2 ms | 15.9 ms |
| Seven-day analytics | 15.0 ms | 18.3 ms |
| Open task list | 10.3 ms | 14.3 ms |
| One prediction with plan | 6.4 ms | 10.6 ms |

The recent-assessments query selects the requested page before joining patient and review data. A previous development run of the earlier query gave a 70.8 ms median on the same fixture. Run your own measurements before choosing infrastructure or setting service targets.

## Standalone browser demo

The public link in the README opens a self-contained copy of the interface at a fixed Git revision. It needs no API credentials or connection to a patient database. The source in [demo](../demo) uses the same exported model, numeric transformations, categories, thresholds and synthetic cases as the Java demonstration. The role selector simulates a workflow in a single tab. Keep real records out of it.

To rebuild after changing the web assets or the model, install Node.js 22.12 or later and run these commands from the project root.

```powershell
npm ci --prefix demo
npm --prefix demo test
npm --prefix demo run build
```

The six Node tests cover registration and login, prediction parity, the initial queue, a complete assessment, patient-specific guidance and local question matching. The build writes [docs/index.html](index.html). To recheck the generated page after installing Playwright as above, run the following in PowerShell.

```powershell
Remove-Item Env:CARESYNC_URL -ErrorAction SilentlyContinue
$env:PORTABLE_DEMO="1"
node tests/browser.cjs
```

The test serves the file on a temporary loopback port. Set `CARESYNC_URL` to a published demo URL to test a hosted copy. Clear `PORTABLE_DEMO` before testing the Java backend again. After publishing a changed file, update the README links to the tested revision.

Both public links passed the signed-out Chromium workflow, including patient registration, scoring, task approval, review, outcome tracking, CSV download and role switching. The public build shows Dr. Nivas Puli as the doctor and uses initials for the profile picture.
