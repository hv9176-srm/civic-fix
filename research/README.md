# Research notes: recognising civic issues from photos

Material for the paper: what was tested, how, the results and their limits. Every number below comes from
`results.json`, which `evaluate.py` writes.

## Question

Citizens photograph a problem and CivicFix suggests its category, which decides the department. **How well does a
general image model (CLIP ViT-B/32) do this without training, and does better wording of the category descriptions help?**

## Photos

| Set | What it is | Used for | Photos |
|---|---|---|---|
| Bench dev | MunicipalBench, computer-generated street scenes | Choosing the method | 180 (30 per category) |
| Bench test | MunicipalBench, different images | Final numbers | 300 (50 per category) |
| Real test | Civic_Issues, real photos, mostly close up | Final numbers | 281 (96 pothole, 95 garbage, 90 unrelated) |

- Sources: [MunicipalBench](https://huggingface.co/datasets/govtech/municipalbench-full) (GovTech Singapore licence) and
  [Civic_Issues](https://huggingface.co/datasets/anshumanshahu/Civic_Issues) (**no licence or origin stated; some photos
  carry stock-photo marks, so do not print them in the paper**). `prepare_data.py` pins the exact versions.
- MunicipalBench has 97 classes. Their mapping to our six categories is in `prepare_data.py` and was fixed before any
  model was run. Images showing two of our categories, or an unclear class, were left out.
- After looking at the real photos, and before scoring them, we left out the "water leak" folder (mostly household pipes)
  and nine wrongly labelled photos (`exclusions.csv`). Ten near-copies were removed automatically.

## Methods compared

All use the same image model.

| Name | Method |
|---|---|
| single | One description per category. The version first connected to CivicFix |
| mean | Six descriptions per category, averaged. **Now used in CivicFix** |
| sum | Six descriptions per category, probabilities added |
| probe | Logistic regression on CLIP image features, trained on the 180 dev images |

On the dev images, macro F1 was 0.522 for single, **0.658 for mean**, 0.577 for sum and 0.643 for probe (5-fold
cross-validation), so mean was chosen. Showing CLIP several crops of each photo instead of its middle square did not
help on the dev images (macro F1 0.58 to 0.66 across eight variants).

## Results on the test photos

Accuracy, with 95% bootstrap intervals:

| Method | Bench test (300) | Real test (281) |
|---|---|---|
| Always the same answer | 16.7% | 34.2% |
| single | 51.3% (46.7 to 55.7) | 81.9% (77.6 to 85.8) |
| **mean** | **56.7% (51.7 to 62.0)** | **79.7% (75.4 to 84.0)** |
| sum | 53.7% (48.3 to 59.0) | 82.9% (79.0 to 87.2) |
| probe | 65.3% (60.0 to 70.3) | 77.2% (72.6 to 81.5) |

Compared with single (exact McNemar test, not corrected for making several comparisons):

- **mean:** better on the bench images (p = 0.048), no clear difference on real photos (p = 0.50).
- **probe:** clearly better on the bench images (p < 0.001), but not on real photos (p = 0.19), where it found only 48% of
  the unrelated ones. It learned from computer-generated images, and that did not carry over.

Share of each category that mean recognised (recall):

| | Pothole | Garbage | Damaged road | Streetlight | Drainage | Other |
|---|---|---|---|---|---|---|
| Bench test | 64% | 58% | 30% | 72% | 82% | 34% |
| Real test | 68% | 100% | not tested | not tested | not tested | 71% |

- **When the model is unsure, it is wrong more often.** At 50% confidence or more, mean was right on 70.9% of the bench
  images it kept (68.7% of them). Below 50%, CivicFix files the complaint as "Other" for staff to decide.
- **Many mistakes do not change the department.** On real photos, 30 of the 96 potholes were called "damaged road", which
  goes to the same team. Counting those as right, 90.4% reached the right department with mean and 93.2% with single.
  This measure was added after seeing the results, so call it exploratory.
- Recognising one photo took about 0.1 seconds on a laptop processor (AMD Ryzen 5 4500U), without a graphics card.

## What we can and cannot claim

**Can:** a general model with no training recognises clear, close-up photos of common issues fairly well, and wide scenes
with small problems much less well. Wording helped on the wide scenes. A person must still confirm the answer.

**Cannot:**
- **Not accuracy for real CivicFix users.** The bench images are computer-generated Singapore scenes, and its authors say
  it is not validated as a measure of performance on real reports.
- **Real photos of streetlights, drains and damaged roads were not tested.**
- **Severity, priority and shortened text have not been evaluated.** Severity and priority combine hand-written rules with
  an untested CLIP estimate.
- The real labels were checked only once, by an AI assistant looking at small previews. The team should check them again.
- The mean advantage is small, and the p-value is close to 0.05.
- Numbers on the dashboard's Insights page come from demo data until real people use the system.

## Work that would make the paper stronger

1. **Your own photos.** Take 30 to 50 real photos per category around the campus and city, without faces or number plates.
2. **A severity study.** Have three people rate the same 100 complaints separately, report how well they agree (Fleiss'
   kappa), then compare CivicFix with their majority.
3. **A small user trial.** Get permission first if your college requires it. Then use Insights → Download CSV: it has
   no names, text, photos or places.
4. **Train on real photos** and test on photos from a different source, since the probe failed to carry over.

Do not tune anything on the test photos: each look makes the final numbers less trustworthy.

## Repeat the experiment

From `research/`, after installing `ai-service/requirements.txt` in `backend/.venv`:

```powershell
..\backend\.venv\Scripts\python prepare_data.py    # downloads about 1 GB
..\backend\.venv\Scripts\python evaluate.py dev
..\backend\.venv\Scripts\python evaluate.py test
```

`predictions_bench.csv` and `predictions_real.csv` hold every answer, for making figures.

## Software and models to cite

CLIP ViT-B/32 (`openai/clip-vit-base-patch32`), DistilBART (`sshleifer/distilbart-cnn-12-6`), MunicipalBench v1.0.0-rc1,
Civic_Issues, PyTorch 2.16.0 and Transformers 4.57.6. Look up each project's own page for the correct reference.
