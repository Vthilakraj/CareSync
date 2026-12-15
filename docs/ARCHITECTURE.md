# Architecture and implementation guide

## Shared backend

```mermaid
flowchart LR
  Web[Browser client] -->|Session + CSRF| API
  Console[Java HttpClient] -->|Session + CSRF| API
  API[Spring Security and REST] --> W[Transactional workflow]
  API --> R[Queries and reports]
  API --> G[Patient education rules]
  Web --> Q[Local question matching]
  W --> P[Java logistic predictor]
  W --> T[Recommendation service]
  W --> J[JDBC repositories]
  R --> J
  J --> DB[(MySQL)]
  Flyway --> DB
  UCI[UCI 296] --> Python[Offline training]
  Python --> Model[Versioned JSON]
  Model --> P
```

Spring Boot serves all HTML, styles, scripts and assets from the same origin. The server receives validated requests from both clients. Prediction and task creation share a transaction. A locked encounter and unique prediction key make a repeated prediction request idempotent. The combined assessment endpoint also inserts the encounter in that transaction.

## Entity relationships

```mermaid
erDiagram
    PATIENTS ||--o{ ENCOUNTERS : has
    ENCOUNTERS ||--o| PREDICTIONS : receives
    PREDICTIONS ||--o{ ACTION_TASKS : generates
    PREDICTIONS ||--o{ CLINICAL_REVIEWS : receives
    ENCOUNTERS ||--o| OUTCOMES : records
    USERS ||--o{ CLINICAL_REVIEWS : writes
    USERS ||--o{ ACTION_TASKS : owns
    USERS ||--o{ OUTCOMES : records
    USERS ||--o{ AUDIT_EVENTS : performs
    USERS {
        bigint id PK
        varchar username UK
        varchar password_hash
        varchar user_role
    }
    PATIENTS {
        bigint id PK
        varchar patient_code UK
        varchar name
        varchar age_group
        varchar gender
    }
    ENCOUNTERS {
        bigint id PK
        bigint patient_id FK
        date admitted_at
        date discharged_at
        int time_in_hospital
        int number_inpatient
    }
    PREDICTIONS {
        bigint id PK
        bigint encounter_id FK
        double probability
        varchar label
        varchar risk
        varchar model_version
        double threshold_value
    }
    ACTION_TASKS {
        bigint id PK
        bigint prediction_id FK
        bigint owner_id FK
        varchar rule_code
        varchar status
        date due_at
    }
    CLINICAL_REVIEWS {
        bigint id PK
        bigint prediction_id FK
        bigint reviewer_id FK
        varchar disposition
        varchar notes
    }
    OUTCOMES {
        bigint id PK
        bigint encounter_id FK
        bigint actor_id FK
        boolean early_readmission
        date observed_at
    }
    AUDIT_EVENTS {
        bigint id PK
        bigint actor_id FK
        varchar event_action
        bigint target_id
    }
```

The diagram lists selected fields. [V1](../server/src/main/resources/db/migration/V1__care.sql) defines all eight domain tables and their integrity constraints. [V2](../server/src/main/resources/db/migration/V2__dashboard_access.sql) indexes dashboard access. Flyway maintains its own schema history.

## Code walkthrough

All server Java paths below start at [server/src/main/java/com/caresync](../server/src/main/java/com/caresync).

| Milestone | Files | What to look for |
| --- | --- | --- |
| 1. Build | Root, server and console `pom.xml`, `CareSync.java` | The parent build targets Java 21 and bootstraps initial accounts before accepting connections. |
| 2. Domain | `model/Patient.java`, `model/Encounter.java`, `dto/Requests.java` | Records keep state private and immutable. Validated inputs restrict categories, ranges and dates. |
| 3. Database | `repository/PatientRepository.java`, `JdbcPatients.java`, `Store.java`, `ReadModel.java` | An interface describes patient operations. Its JDBC implementation binds parameters. Generated keys connect records. |
| 4. Services | `service/Workflow.java`, `Bootstrap.java` | Transactions roll back incomplete writes. The seed uses a fixed generator and the same scoring service. |
| 5. REST and identity | `controller/CareApi.java`, `SessionController.java`, `security/SecurityConfig.java`, `exception/Errors.java` | Authentication identifies the caller. Method security authorizes actions. A session token protects state changes. |
| 6. Console | [Console.java and Client.java](../console/src/main/java/com/caresync/cli) | The menu calls a separate HTTP client. It handles cookies and CSRF and never queries MySQL. |
| 7. ML | `prediction/RiskPredictor.java`, `LogisticPredictor.java`, `RiskPolicy.java` | The workflow depends on an interface. The implementation standardizes counts and applies one-hot category weights. A policy labels results. |
| 8. Review | `recommendation/RecommendationService.java`, `service/Workflow.java` | A list of tasks depends on risk and encounter inputs. The clinician remains responsible for decisions. |
| 9. Browser | [Static assets](../server/src/main/resources/static) | `app.js` handles routing and sessions. `views.js`, `forms.js`, `charts.js` and `ui.js` render the workflow and escape user data. |
| 10. Reporting | `service/Insights.java` | An abstract report supplies a common rendering method. RiskCsv implements the header and row methods. Streams and maps summarize data. A priority queue retains five pending records. |
| 11. Verification | [Server tests](../server/src/test/java/com/caresync) and [browser test](../tests/browser.cjs) | Check correctness at the math, transaction, endpoint and user-interface boundaries. |

## REST reference

All paths start with `/api`. GET `/csrf` sets a session cookie and provides the CSRF header name and token. Include that header for every state change. After a login, get a fresh token. The password endpoint accepts form-encoded username and password. Other bodies use JSON. See the [runnable collection](CareSync.postman_collection.json) for concrete payloads.

| Method | Resource | Meaning |
| --- | --- | --- |
| GET | `/csrf`, `/auth/me` | Session state and identity |
| POST | `/auth/login`, `/auth/logout`, `/auth/demo?role=DOCTOR` | Login, logout or opt-in synthetic role |
| POST | `/auth/signup` | Doctor or staff registration. Requires CSRF. Non-demo accounts await approval. |
| GET | `/auth/requests` | First 50 pending accounts, administrator only |
| POST | `/auth/requests/{id}/approve`, `/auth/requests/{id}/reject` | Administrator decision on a pending registration |
| GET, POST | `/patients` | Search by `q` and zero-based `page`, or create a patient |
| GET, PUT | `/patients/{id}` | Read history or edit demographics |
| POST | `/encounters`, `/encounters/{id}/predictions` | Record and then score from the console |
| POST | `/assessments` | Record and score atomically from the browser |
| GET | `/predictions`, `/predictions/{id}`, `/predictions/{id}/tasks` | List, details and plan. Filters include `q`, `review` and `risk` |
| GET | `/tasks`, `/owners` | Filter by status, name and rule. Follow-ups use `rule=FOLLOW_UP` |
| PATCH | `/tasks/{id}` | Change status, owner, due date or clear the date |
| POST | `/predictions/{id}/reviews` | Append an independent clinical decision and notes |
| POST | `/encounters/{id}/outcomes` | Record a separate observed outcome once |
| GET | `/analytics`, `/reports/risk.csv` | Inclusive ISO date parameters `from` and `to`, up to 366 days |
| GET | `/counts`, `/priorities`, `/audit` | Open work, top five pending scores and protected activity log |

Dates use UTC. Aggregate risk counts are per assessment. The dashboard shows registered patients through the end date. The open task and pending review cards refer to assessments created in the selected period. The sidebar and notification queue cover all open work. CSV rows exclude names, patient codes, credentials and free-text notes.

## Patient guide and questions

Assessment creation, encounter scoring and individual prediction details return a `guide` array. Each item has an ID, title, question and instruction. The Java service and standalone browser demo select the first matching instruction in [patient-guide.json](../server/src/main/resources/patient-guide.json) for each topic. The last entry is the fallback. Rules use the selected encounter, its risk band and the most recent review. They never interpret review notes or change a saved score, task or decision. In the browser, an open follow-up task can add a due date. A team deadline does not confirm a patient appointment.

[Ask CareSync](../server/src/main/resources/static/questions.js) compares English questions with short topic examples using TF-IDF and cosine similarity in the browser. Safety rules take priority. Low-similarity questions get a prompt to select a topic. The assistant retrieves prewritten education and cannot reliably recognize symptoms, interpret current values, prescribe or diagnose. Questions stay in the browser. The application never sends them to a language model or writes them to the database. Selecting a reference opens an external public health page.

Educational references include [NIDDK guidance on managing diabetes](https://www.niddk.nih.gov/health-information/diabetes/overview/managing-diabetes) and CDC information on [meals](https://www.cdc.gov/diabetes/healthy-eating/index.html), [foot care](https://www.cdc.gov/diabetes/diabetes-complications/diabetes-and-your-feet.html) and [sick days](https://www.cdc.gov/diabetes/living-with/managing-sick-days.html). The demonstration has no clinical validation.

## State changes

A doctor can approve or dismiss a pending task. Approved tasks may be completed by a doctor or staff member or dismissed by a doctor. Completed and dismissed tasks are closed. Scheduling is available to doctors on open tasks. Task updates lock the row to avoid competing state transitions.

Clinical reviews are append-only. The most recent disposition appears on the list. Recording a decision never writes an outcome. A positive outcome stores the date of return within 30 days. A negative outcome uses an observation date at least 30 days after discharge. Neither outcome changes the original prediction.

## Presentation notes

- Show one encounter in both clients. Explain why HTTP and a shared transaction boundary prevent two versions of the logic.
- Show how a repeated patient could cause information leakage if visits were split independently. The training script splits by the patient key first.
- Compare recall and accuracy against the majority baseline. Use the confusion matrix to explain what the 50% threshold misses.
- Demonstrate a staff user completing an approved task. Explain how server-side role restrictions still apply if someone bypasses a hidden button.
