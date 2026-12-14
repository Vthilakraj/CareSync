# Model card · UCI296-LR-1.0

## Scope

The outcome is a **recorded inpatient readmission in fewer than 30 days** following an encounter involving diabetes. The model estimates that dataset label. A missing return in the records does not establish that a person stayed well. The scope includes diabetes mellitus without assuming a particular type.

This educational model has no prospective validation. It should never be used for triage, diagnosis, treatment, admission or discharge. New urgent symptoms require immediate clinical assessment under local protocol.

## Data and eligibility

John Clore, Krzysztof Cios, Jon DeShazo and Beata Strack. [Diabetes 130-US Hospitals for Years 1999–2008](https://doi.org/10.24432/C5230J), UCI Machine Learning Repository, 2014. [Source, feature definitions and download](https://archive.ics.uci.edu/dataset/296/diabetes+130-us+hospitals+for+years+1999-2008) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Derived artifacts reflect filtering, grouped splitting, standardization, one-hot encoding, fitting and evaluation. The website uses fictional examples generated independently of dataset rows.

- The original 101,766 encounters have 11,357 `<30`, 35,545 `>30` and 54,864 `NO` labels. Only `<30` maps to 1. The other two map to 0.
- The supplied `IDS_mapping.csv` identifies death or hospice codes 11, 13, 14, 19, 20 and 21. We also excluded 9 and 12 because they do not clearly represent a completed discharge. These exclusions removed 2,447 rows. Other dispositions, including ambiguous and transfer destinations, remain a limitation.
- Three additional records had invalid gender. No duplicate encounter IDs were found. The final population was 99,316 encounters across 69,977 patients.
- `None` in the HbA1c or glucose category means no measurement. It is retained as a category. Missing required inputs are rejected. No values are silently imputed.
- Patient identifiers are used only for disjoint splitting. The outcome, names, discharge destination, patient and encounter IDs never enter the fitted features.

## Features available at assessment

| Kind | Ordered UCI fields | Transform |
| --- | --- | --- |
| Counts and duration | time_in_hospital, number_inpatient, number_emergency, number_outpatient, num_medications, number_diagnoses, num_lab_procedures | Subtract training mean and divide by training standard deviation |
| Categories | age, gender, A1Cresult, max_glu_serum, insulin, change, diabetesMed | One indicator per training category |

Prior visits cover the preceding year. Age brackets include the lower bound and exclude the upper bound. HbA1c and glucose use source categories. The recorded gender categories are a historical dataset constraint. This restricted representation is unsuitable for general deployment. The app saves an encounter snapshot so later patient edits cannot change an old assessment.

## Training and selection

GroupShuffleSplit first sets aside 15% of patient groups using seed 87, then assigns 15/85 of the remaining groups to validation using seed 88. The script asserts patient disjointness. All eligible encounters of one patient stay together. The fractions refer to patients, so the encounter fractions differ slightly.

| Split | Patients | Encounters | Early returns | Prevalence |
| --- | ---: | ---: | ---: | ---: |
| Training | 48,983 | 69,515 | 7,947 | 11.43% |
| Validation | 10,497 | 14,911 | 1,611 | 10.80% |
| Held-out test | 10,497 | 14,890 | 1,745 | 11.72% |

One unweighted L2 logistic regression uses a training-only StandardScaler and OneHotEncoder. Validation log loss selected C = 10 from 0.001, 0.01, 0.1, 1 and 10. A validation-only search in steps of 0.01 selected the highest F1 among thresholds flagging at most 25% of encounters. This hypothetical workload constraint selected 0.13 and flagged 22.05% on validation. This exercise does not estimate the clinical costs of errors.

The [export](../model-artifacts/logistic.json) includes the 35 transformed feature names, categories, numeric transforms, intercept, weights, class mapping, selected threshold and demo threshold. Java validates feature order and uses a numerically stable sigmoid. The packaged service requires the model. Missing or inconsistent artifacts prevent startup. Four synthetic [fixture probabilities](../model-artifacts/fixtures.json) match Java within 10⁻¹².

## Held-out results

Each row uses the same held-out predictions. The baseline assigns a constant zero probability. Its precision uses the zero-division convention of 0.

| Operating point | TN | FP | FN | TP | Precision | Recall | F1 | Accuracy | Flagged |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Selected 0.13 | 10,474 | 2,671 | 1,092 | 653 | 19.65% | 37.42% | 0.258 | 74.73% | 22.32% |
| Demo 0.50 | 13,111 | 34 | 1,714 | 31 | 47.69% | 1.78% | 0.034 | 88.26% | 0.44% |
| Always NO | 13,145 | 0 | 1,745 | 0 | 0% | 0% | 0 | 88.28% | 0% |

| Probability metric | Logistic model | Constant zero |
| --- | ---: | ---: |
| AUROC | 0.6405 | 0.5000 |
| Average precision | 0.2063 | 0.1172 |
| Brier score | 0.1002 | 0.1172 |

A high accuracy figure here can conceal very low recall. Even the validation-selected operating point missed 1,092 early returns and generated 2,671 false positives. No threshold is recommended for care decisions.

### Calibration by equal-frequency decile

| Decile | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mean predicted % | 6.48 | 7.65 | 8.37 | 9.04 | 9.70 | 10.42 | 11.32 | 12.58 | 14.78 | 25.00 |
| Observed % | 5.57 | 6.98 | 7.59 | 7.72 | 9.94 | 11.89 | 13.23 | 13.57 | 16.25 | 24.45 |

### Subgroups at 0.13

| Historical group | Encounters | AUROC | Precision | Recall |
| --- | ---: | ---: | ---: | ---: |
| Female | 8,052 | 0.633 | 19.75% | 37.81% |
| Male | 6,838 | 0.649 | 19.51% | 36.93% |
| Under 60 | 4,958 | 0.682 | 24.90% | 36.87% |
| 60 or older | 9,932 | 0.613 | 18.07% | 37.65% |

These are descriptive checks. Repeated visits within a split are correlated. The estimates lack patient-level uncertainty intervals, temporal testing, hospital holdout and external validation. Historical US care, incomplete follow-up, coding changes and demographic limitations constrain generalizability, including to present-day Indian hospitals. Review any proposed use locally with clinicians, privacy specialists and governance teams.

### Software demonstration

Default review bands are LOW below 30%, MEDIUM from 30% to below 70%, and HIGH from 70%. The independent YES boundary defaults to 50%. Predictions store the applied binary threshold and model version. The generated examples include unusually frequent prior admissions to show the different bands. Synthetic distribution and synthetic outcomes must never be used to evaluate the trained model.

## Reproduce on Python 3.12

Run from the repository root in a separate offline-training environment. The command downloads the UCI archive over HTTPS, verifies the original CSV SHA-256 in the script and replaces three derived JSON files. For a local copy pass the original `diabetic_data.csv` path as the first argument. Keep it outside the repository.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r training\requirements.txt
$env:OPENBLAS_NUM_THREADS="1"
$env:OMP_NUM_THREADS="1"
.\.venv\Scripts\python.exe training\train.py
.\mvnw.cmd clean verify
```

See [training script](../training/train.py) and [machine-readable results](../model-artifacts/evaluation.json). Floating-point differences across BLAS implementations are possible. Freeze any new evaluation design before inspecting new test results. If you replace the trained model, bump its version, recheck the app thresholds, fixtures and help text, and rebuild the JAR.
