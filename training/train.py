"""Offline only. Run from repository root with Python 3.12."""
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile
from io import BytesIO
import hashlib
import json
import sys

import numpy as np
import pandas as pd
from sklearn.calibration import calibration_curve
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (average_precision_score, brier_score_loss, confusion_matrix,
                             log_loss, precision_recall_fscore_support, roc_auc_score)
from sklearn.model_selection import GroupShuffleSplit
from sklearn.preprocessing import OneHotEncoder, StandardScaler

URL = "https://archive.ics.uci.edu/static/public/296/diabetes+130-us+hospitals+for+years+1999-2008.zip"
SHA = "0689e7ec031237dc63031b938805c48377748761a3b26acab621567afa24df97"
NUM = ["time_in_hospital", "number_inpatient", "number_emergency", "number_outpatient",
       "num_medications", "number_diagnoses", "num_lab_procedures"]
CAT = ["age", "gender", "A1Cresult", "max_glu_serum", "insulin", "change", "diabetesMed"]
OUT = Path("model-artifacts")
OUT.mkdir(exist_ok=True)


def write(name, content):
    (OUT / name).write_text(json.dumps(content, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def split(df, fraction, seed):
    splitter = GroupShuffleSplit(n_splits=1, test_size=fraction, random_state=seed)
    a, b = next(splitter.split(df, groups=df.patient_nbr))
    return df.iloc[a], df.iloc[b]


def metrics(y, p, t):
    pred = p >= t
    precision, recall, f1, _ = precision_recall_fscore_support(y, pred, average="binary", zero_division=0)
    return dict(n=len(y), threshold=float(t), prevalence=float(y.mean()), flagged=float(pred.mean()),
                confusion=confusion_matrix(y, pred, labels=[0, 1]).tolist(), precision=precision,
                recall=recall, f1=f1, accuracy=float(np.mean(y == pred)), auroc=roc_auc_score(y, p),
                averagePrecision=average_precision_score(y, p), brier=brier_score_loss(y, p))


def main():
    raw = Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else ZipFile(
        BytesIO(urlopen(URL, timeout=90).read())).read("diabetic_data.csv")
    if hashlib.sha256(raw).hexdigest() != SHA:
        raise ValueError("Unexpected UCI file. Verify eligibility and schema before retraining.")
    # The literal category "None" means test not measured.
    data = pd.read_csv(BytesIO(raw), keep_default_na=False)
    assert set(data.readmitted) == {"NO", ">30", "<30"}
    assert data.encounter_id.is_unique
    excluded = data.discharge_disposition_id.isin([11, 13, 14, 19, 20, 21, 9, 12])
    eligible = data.loc[~excluded].copy()
    invalid = eligible[NUM + CAT].isin(["", "?", "Unknown/Invalid"]).any(axis=1)
    eligible = eligible.loc[~invalid].copy()
    assert not eligible[NUM + CAT].isna().any().any()
    eligible["target"] = (eligible.readmitted == "<30").astype(int)
    dev, test = split(eligible, .15, 87)
    train, val = split(dev, .15 / .85, 88)
    assert not set(dev.patient_nbr) & set(test.patient_nbr)
    assert not set(train.patient_nbr) & set(val.patient_nbr)
    report = dict(source=len(data), dispositionExcluded=int(excluded.sum()), invalid=int(invalid.sum()))
    for key, part in [("train", train), ("validation", val), ("test", test)]:
        report[key] = dict(encounters=len(part), patients=int(part.patient_nbr.nunique()),
                           positive=int(part.target.sum()), prevalence=float(part.target.mean()))
    transform = ColumnTransformer([("num", StandardScaler(), NUM), ("cat", OneHotEncoder(), CAT)])
    x = transform.fit_transform(train)
    xv = transform.transform(val)
    candidates = []
    for c in (.001, .01, .1, 1, 10):
        model = LogisticRegression(C=c, max_iter=1500, tol=1e-8).fit(x, train.target)
        pv = model.predict_proba(xv)[:, 1]
        candidates.append((log_loss(val.target, pv), c, model, pv))
    loss, c, model, pv = min(candidates, key=lambda z: z[0])
    report["validationLossByC"] = {str(k): float(v) for v, k, *_ in candidates}
    # Maximize validation F1 while limiting the hypothetical review queue to 25%.
    scores = [metrics(val.target, pv, t / 100) for t in range(1, 91)]
    choice = max((m for m in scores if m["flagged"] <= .25), key=lambda m: m["f1"])
    report["validationSelection"] = choice
    scaler, encoder = transform.named_transformers_["num"], transform.named_transformers_["cat"]
    order = [*NUM, *encoder.get_feature_names_out(CAT).tolist()]
    artifact = dict(version="UCI296-LR-1.0", algorithm="L2 logistic regression", C=c,
                    positive="<30", negative=["NO", ">30"], missing="reject",
                    threshold=choice["threshold"], demoThreshold=.50, featureOrder=order,
                    numeric=NUM, means=scaler.mean_.tolist(), scales=scaler.scale_.tolist(),
                    categorical=CAT, categories=[cats.tolist() for cats in encoder.categories_],
                    intercept=float(model.intercept_[0]), weights=model.coef_[0].tolist())
    assert len(order) == len(artifact["weights"])
    write("logistic.json", artifact)

    # Fixed artificial cases, never copied from any dataset row.
    samples = [[7, 3, 1, 0, 13, 5, 36, "[60-70)", "Female", ">7", "Norm", "Steady", "No", "Yes"],
               [1, 0, 0, 1, 2, 1, 4, "[10-20)", "Male", "None", "None", "No", "No", "No"],
               [13, 12, 5, 4, 39, 9, 90, "[40-50)", "Female", ">8", ">300", "Up", "Ch", "Yes"],
               [3, 0, 2, 5, 7, 4, 32, "[90-100)", "Male", "Norm", ">200", "Down", "Ch", "Yes"]]
    fixtures = pd.DataFrame(samples, columns=NUM + CAT)
    probs = model.predict_proba(transform.transform(fixtures))[:, 1]
    write("fixtures.json", [dict(features=entry, probability=float(p)) for entry, p in
                            zip(fixtures.to_dict("records"), probs)])
    # Fixed analysis plan. Do not use these results for selection.
    y = test.target.to_numpy()
    p = model.predict_proba(transform.transform(test))[:, 1]
    report["heldOut"] = metrics(y, p, choice["threshold"])
    report["demoOperatingPoint"] = metrics(y, p, .5)
    report["majority"] = metrics(y, np.zeros_like(p), .5)
    observed, expected = calibration_curve(y, p, n_bins=10, strategy="quantile")
    report["calibrationDeciles"] = dict(observed=observed.tolist(), predicted=expected.tolist())
    groups = {g: test.gender == g for g in ("Female", "Male")}
    groups["ageUnder60"] = test.age.str.extract(r"(\d+)")[0].astype(int) < 60
    groups["age60Plus"] = ~groups["ageUnder60"]
    report["subgroups"] = {g: metrics(y[mask], p[mask], choice["threshold"]) for g, mask in groups.items()}
    write("evaluation.json", report)
    print(json.dumps(report["heldOut"], indent=2))
    print("Synthetic fixture scores", probs)


if __name__ == "__main__":
    main()
