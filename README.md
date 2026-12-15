# CareSync

## [Open the live CareSync demo](https://htmlpreview.github.io/?https://github.com/Vthilakraj/CareSync/blob/f870de7e0d6a09e25256f97e146a974e1c12d193/docs/index.html)

**Log in as Dr. Nivas Puli** with username `nivas` and password `CareSync@123`. You can also select **Fill demo credentials** and then **Login to dashboard**.

**Sign Up** creates a fictional Doctor or Care staff profile. Use made-up details and a temporary password. The public demo simulates sign-in in your browser. New accounts work in the same tab until you close it or the UTC day changes. If tab storage is blocked, reloading clears the account. Never enter real credentials or patient data.

[Login screen](docs/screenshots/login.png) · [Sign Up screen](docs/screenshots/signup.png) · [Mobile Sign Up](docs/screenshots/signup-mobile.png) · [Project guide (PDF)](docs/CareSync-Guide.pdf)

[Open a sample patient guide](https://htmlpreview.github.io/?https://github.com/Vthilakraj/CareSync/blob/f870de7e0d6a09e25256f97e146a974e1c12d193/docs/index.html#assessment/1043) and select **Ask CareSync**. Try “What can I eat?” or “What does my risk score mean?”

[Alternate demo link](https://rawcdn.githack.com/Vthilakraj/CareSync/f870de7e0d6a09e25256f97e146a974e1c12d193/docs/index.html) · [Download the standalone HTML file](https://github.com/Vthilakraj/CareSync/blob/main/docs/index.html)

The alternate host may ask you to select **Open the page**. For offline use, open the HTML file on GitHub, select **Download raw file**, then open the downloaded file in a browser.

The public demo runs in your browser with the exported logistic regression model. Role changes are simulated. Edits stay in your tab for the current UTC day. Use fictional data only. The full Java application below provides shared database storage, password-based access and the console.

## Project overview

**Diabetes readmission assessment, clinician review and follow-up** · Java 21 · Spring Boot · MySQL · Maven

CareSync estimates whether an inpatient encounter involving diabetes will have a recorded return in fewer than 30 days. The website and Java console use one authenticated API. A separate rules service suggests review tasks. A doctor records the decision, and the team records the observed outcome later.

**Academic demonstration only. Use fictional data.** The historical model has modest discrimination. The 50% demonstration threshold detected just 31 of 1,745 early returns in the held-out test split. Never use this application to triage, prescribe, diagnose, admit or discharge someone.

![CareSync dashboard with seven days of synthetic assessments](docs/screenshots/dashboard.png)

[Windows & MySQL setup](docs/SETUP.md) · [Architecture and database](docs/ARCHITECTURE.md) · [Model card](docs/MODEL_CARD.md) · [API collection](docs/CareSync.postman_collection.json) · [Testing guide](docs/TESTING.md)

## Patient guidance

Open a recent assessment or select **New assessment**, choose a fictional patient and click **Fill sample values**. The **Patient guide** highlights three next steps based on the encounter and the latest clinical review.

- **Ask CareSync** accepts a short English question or a topic selection. Topics include glucose checks, HbA1c, meals, activity, medicines, follow-up, foot care, sick days, warning signs, next steps and the risk score.
- **Take-home guide** brings all eleven topics together. Choose **Print / Save PDF** to keep a copy of the fictional example.
- The Java console shows the same educational steps when you open an assessment.

Questions stay in the browser. The assistant matches them to prewritten guidance and can miss or misunderstand a question. It cannot assess urgent symptoms, choose a dose or give a diagnosis. See [how the guide works and the educational references](docs/ARCHITECTURE.md#patient-guide-and-questions).

[Desktop assistant](docs/screenshots/assistant.png) · [Mobile assistant](docs/screenshots/assistant-mobile.png)

## Try it with Java 21

Install a full JDK 21 and Git. Maven Wrapper downloads Maven and dependencies on the first build. The trained model and all browser assets ship with the project. A local demo can run entirely with the JDK.

**Windows PowerShell**

```powershell
git clone https://github.com/Vthilakraj/CareSync.git
Set-Location CareSync
.\mvnw.cmd clean verify
$env:DEMO="true"
java -jar .\server\target\server-1.0.0.jar
```

**macOS or Linux**

```bash
git clone https://github.com/Vthilakraj/CareSync.git
cd CareSync
./mvnw clean verify
DEMO=true java -jar server/target/server-1.0.0.jar
```

Open [localhost on port 8080](http://localhost:8080). Wait for the server to report that it has started. This command uses temporary H2 storage if no database variables are set. Restarting restores the initial demo in that mode. For persistent storage, follow the [MySQL instructions](docs/SETUP.md#persistent-mysql).

**Open a second terminal** in the project directory for the console. Run `.\mvnw.cmd -pl console compile exec:java` on Windows or `./mvnw -pl console compile exec:java` on Linux and macOS. Choose `1`, then enter `DOCTOR` in demo mode. Use `3` to look up a code and `6` to open an assessment by its numeric ID.

## Five-minute walkthrough

1. Change the date range on the dashboard. Select a legend label to show or hide a risk band. The bell lists up to five pending assessments ordered by estimated probability.
2. Choose **New assessment → Add patient**. For a reproducible example, enter an unused code, a fictional name, age 60–69 and Female. Choose **Save and continue**.
3. Click **Fill sample values**. In this fictional example there are no new urgent symptoms. Select **No** and run the assessment. Expect about **18.9%, LOW, NO** under the example settings.
4. Assign a follow-up to a team member and set its due date. Approve the task. Switch to **Care staff** in the profile menu to mark the task complete.
5. Return as **Doctor** to record a disposition and notes. A separate outcome entry needs the date of a return within 30 days or at least 30 days of observation for a negative result. Use an older fictional encounter to try this.
6. Open **Reports** for daily counts and a date-filtered CSV. Search for the same patient in the console to verify the saved plan.

[Assessment screen](docs/screenshots/assessment.png) · [Mobile dashboard](docs/screenshots/mobile.png) · [Mobile encounter form](docs/screenshots/encounter.png)

## What is included

| Area | Implementation |
| --- | --- |
| Client | Responsive HTML, CSS and JavaScript modules, local SVG charts, search, pagination and keyboard controls |
| Server | Spring Boot 3.5.16, Spring Security, Jakarta Validation, JDBC, Flyway, BCrypt and CSRF |
| Console | Java HttpClient with a session cookie jar and CSRF renewal |
| Data | MySQL 8.4, three migrations, synthetic seed generator and a temporary H2 option |
| ML | Offline patient-grouped logistic regression, export, Java inference and parity fixtures |
| Patient education | Encounter-based guidance, local question matching across 11 topics and a printable handout |
| Workflow | Separate assessment, task status, owner, due date, review history, outcomes and audit log |
| Verification | JUnit, MockMvc, interactive console checks, Playwright and a Postman collection |

## Model results

The logistic model was trained on 69,515 eligible encounters and evaluated on 14,890 held-out encounters from different patients. AUROC was **0.641** and average precision was **0.206**. The validation-selected 13% threshold achieved 37.4% recall and 19.6% precision on the test split. The software defaults to the requested 50% demonstration threshold. Neither operating point has clinical validation. The synthetic dashboard deliberately includes many high scores to demonstrate the workflow.

Clore, Cios, DeShazo and Strack. [Diabetes 130-US Hospitals for Years 1999–2008](https://doi.org/10.24432/C5230J). UCI Machine Learning Repository, 2014. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [model card](docs/MODEL_CARD.md) for exclusions, calibration, subgroup metrics, limitations and reproduction. Raw patient rows are excluded from this repository.

## Security and scope

Demo mode is opt-in. The demo credentials select a simulated doctor role and do not protect access to the public sample. Anyone with access to the demo can change roles. Keep the instance private and separate from password-based installations. Store secrets in environment variables. For any nonlocal installation use a trusted HTTPS endpoint, secure cookies, database TLS and restricted network access. There is no clinical validation, regulatory certification or integration with a real hospital system.

Outside demo mode, Java server signup requires a configured administrator. After verifying the applicant and role, open **Profile → Account requests** to approve or reject the registration. The server hashes passwords with BCrypt. Approved accounts work in both the web and Java console clients. See [account setup](docs/SETUP.md#signing-in).

The local interface uses [Inter](docs/Inter-LICENSE.txt) and [Lucide](docs/Lucide-LICENSE.txt) icons. Dr. Nivas Puli is the doctor display name for the simulation. All patient records are fictional.
