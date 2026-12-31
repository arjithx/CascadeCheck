# CascadeCheck

Explore how a Payment outage affects Checkout. Follow a request through a service network, spend a small testing budget, then change the traffic and worker count to see when a queue fills. Train two models on the results and compare them with a simple baseline.

**All traffic, outages and measurements are simulated.** The models learn this simulator. They cannot establish how a production service will behave. No requests go to real payment systems.

## Run locally in VS Code

Install Python 3.11 and VS Code. Extract the ZIP, choose **File → Open Folder** and open the folder containing `app.py` and `requirements.txt`. Choose **Terminal → New Terminal**. Use the block for your operating system.

### macOS

```sh
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
PORT=5089 python app.py
```

### Windows PowerShell

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:PORT = "5089"
.\.venv\Scripts\python.exe app.py
```

Leave the terminal running and open [http://127.0.0.1:5089/](http://127.0.0.1:5089/) in a browser with JavaScript enabled. Flask serves both the pages and the lab API. SQLite comes with Python. [requirements.txt](requirements.txt) pins Flask, NumPy, scikit-learn, pytest and the hosting server Gunicorn. The browser assets are bundled, so there is no Node.js build step.

- **Stop** with **Ctrl+C** in the server terminal.
- **Restart** from the project folder with `PORT=5089 .venv/bin/python app.py` on macOS or the last two Windows commands above.
- **Address already in use** means another program has the port. Check whether the lab is already open at the local link. Otherwise change `5089` to `5090` in the launch command and browser address. Without `PORT`, Flask uses port 5000.

The local address works only on the computer running Flask. For a shared HTTPS site with a persistent SQLite disk, follow [DEPLOY.md](DEPLOY.md). It includes cost review, setup and a restart check. Visitors to a hosted site need only a browser.

## Try the nine chapters

1. Open **Learn** in chapter 1. Rotate the network and follow the outage. Emerald means healthy, red means failing and dashed gold marks an uncertain dependency.
2. Chapters 2–5 trace Checkout's call to Payment, show retries and fallback, reveal hidden dependencies and compare low and high loads.
3. In chapter 6, choose a check that fits the three-unit budget. Compare total gain with gain per unit spent.
4. Open **Test lab** in chapter 7. Run the experiment below, then choose **Run 100 varied tests** to collect a broader dataset.
5. In **Model lab** in chapter 8, choose **Train models**. Compare the three rows, then use **Predict** to estimate the chance of breaking at a setting. Try the suggested setting in the test lab and train again to save a new version.
6. Chapter 9 explains the limits of the experiment and closes with a short quiz.

Use **Next**, **Back**, the left and right arrow keys, swipe or **Chapters** to move around. **Settings** controls touch feedback, reduced motion and 2D diagrams. A visual pulse provides feedback on devices without vibration support. Use the 2D view if 3D rendering is unavailable.

## Repeat a worker comparison

Set **30 requests/second**, **3 workers**, **1 retry**, **fallback on** and **seed 2026**. Choose **Run test**. Repeat with 2 workers, then 6, keeping everything else fixed. Each worker is one simulated Checkout slot handling one request at a time. Changing this number does not start extra operating-system processes.

Each row below compares healthy Payment with failed Payment on the same 300 simulated requests. The queue and latency columns show **healthy → failed**.

| Workers | Healthy errors | Failed errors | Peak waiting | Mean latency (ms) | Broke? |
| ---: | ---: | ---: | ---: | ---: | :--- |
| 3 | 0% | 34% (102) | 4 → 8 | 39.048 → 308.103 | Yes |
| 2 | 0% | 96% (288) | 5 → 8 | 45.276 → 318.873 | Yes |
| 6 | 0% | 0% (0) | 0 → 4 | 37.859 → 146.756 | No |

With two workers, 147 requests are rejected immediately and 141 more miss the deadline. The queue reaches the same eight-place limit as with three workers, yet many more requests fail. Mean latency includes immediate rejections at zero milliseconds. Read it alongside the error and rejection counts.

### What one run measures

[simulator.py](simulator.py) draws exactly `10 × rate` arrivals over ten simulated seconds. Both scenarios begin empty and reuse the same seeded schedule. Checkout takes 10–25 ms of its own work. Healthy Payment takes 10–30 ms. Failed Payment times out after 50 ms per attempt. Each retry adds 8 ms of backoff before the next attempt. Fallback takes 12 ms when enabled. The worker stays occupied throughout.

Checkout counts an error if the waiting queue is full, if the response takes longer than 500 ms including waiting, or if Payment fails with fallback disabled. Each request counts at most once. **Broke** means the failed error rate minus the healthy error rate is at least **5 percentage points**. For 300 requests, exactly 15 additional errors qualify. The code compares integer counts before rounding.

One batch samples 25 distinct settings in each combination of traffic band (1–30 or 31–60 requests/second) and fallback (off or on). Each run saves its own seed. Fresh batches and the resulting model scores can vary.

## Interpret the models

[model.py](model.py) uses only rate, workers, retries and fallback as features. A stable hash of this four-value group assigns roughly one fifth of settings to the test set. All repetitions of a setting stay together across seeds and retraining. Training requires at least 40 rows and 16 distinct settings, including at least 10 training settings and 3 test settings. Both outcomes must occur in the training data.

- **Logistic regression** standardizes inputs using the training data.
- **Decision tree** uses at most four levels of splits and at least three observations per leaf.
- **Majority baseline** always chooses the most frequent training outcome, choosing 0 in a tie. It reports that hard guess as 0 or 1.

Scores use held-out rows. A prediction of 0.5 or higher means **Broke** (1). **Accuracy** is the fraction correct, so higher is better. **Brier score** is the mean of `(predicted probability − actual 0 or 1)²`, so lower is better. The confusion matrix has actual outcomes as rows and predictions as columns, both ordered 0 then 1. The diagonal counts correct decisions. Check the row count before drawing conclusions. Repeated settings receive more weight and repeated comparisons reuse the holdout.

**Standard uncertainty sampling** suggests the untried training setting whose logistic probability is closest to 0.5. Suggestions reflect the dataset at training time and stop when all eligible settings have been tried. Each training action stores a new version with its parameters, metrics and suggestion. Predicting alone adds no runs.

## Check the budget calculation

In [formulas.py](formulas.py), gain is the expected reduction in Brier loss for predicting a high-load failure from an ideal check. In chapter 6, the probabilities of failure at both loads, high load only, neither load and low load only are 0.2, 0.2, 0.6 and 0. Let `u = 0.2` be the low-load failure probability, `p = 0.4` the high-load probability and `a = 0.2` the probability of both.

| Check | Cost | Gain | Gain per unit |
| --- | ---: | --- | ---: |
| Low load | 1 | `(a − u × p)² / (u × (1 − u)) = 0.09` | 0.09 |
| High load | 3 | `p × (1 − p) = 0.24` | 0.08 |

The low-load check leaves two units, too little to buy the high-load check. With this budget and these two checks, going straight to high load gives the largest total gain. A separate perfect existence check has gain `r × (1 − r) × q²`, where `r` is the probability that the dependency exists and `q` the high-load failure probability given its presence. These examples use specified probabilities independent of the lab dataset.

## HTTP API

Send POST bodies as `application/json` from the same origin. Use an empty object `{}` where indicated. The maximum body size is 2,048 bytes.

| Method and path | Purpose |
| --- | --- |
| `GET /health` or `GET /api/health` | Check the server and SQLite read access |
| `GET /api/game` | Get the budget, costs and calculated gains |
| `GET /api/summary` | Get totals, distinct settings, eight recent runs, version list and latest model report |
| `POST /api/run` | Simulate and save one pair using the settings below |
| `POST /api/batch` | Send `{}` to add 100 pairs and return counts |
| `POST /api/train` | Send `{}` to fit and save a version and return its report |
| `GET /api/models/<version>` | Read a saved version's report by numeric ID |
| `POST /api/predict` | Send the four settings without a seed and optionally include `version`. Defaults to the latest version and returns three estimates |

Example body for `POST /api/run`

```json
{"rate":30,"workers":3,"retries":1,"fallback":true,"seed":2026}
```

Use integers for `rate` (1–60), `workers` (1–8), `retries` (0–3) and optional `seed` (0–2147483647). Omit the seed to generate one. `fallback` must be a JSON boolean. Invalid inputs and insufficient training data return HTTP 400. A missing model returns 404. For 429, wait for the number of seconds in `Retry-After`.

## Shared data and privacy

The server creates `instance/cascade.sqlite3` automatically. Set `CASCADE_DB` to a writable file path to change it. Everyone using the same database contributes to one dataset. Runs include inputs, seeds, timestamps, outcomes and measurements. Versions store numeric model parameters and reports as JSON.

The app requires no account, requests no personal details and keeps no IP addresses in SQLite. Display and feedback preferences are stored locally in the browser when available. Hosting providers may keep access logs.

The API has no deletion route. Keep the database, backups and virtual environment out of source control. The database accepts up to 50,000 runs and 1,000 model versions. At capacity, new writes to the full collection return 507. Shared per-minute limits allow 360 API reads excluding health checks, 120 individual runs, 120 predictions, 5 batches and 6 training calls.

## Tests and bundled assets

Run the suite from the project folder. The tests cover the formulas, paired simulator, model splitting and scoring, SQLite persistence and API behavior.

| Terminal | Command |
| --- | --- |
| macOS | `.venv/bin/python -m pytest -q` |
| Windows PowerShell | `.\.venv\Scripts\python.exe -m pytest -q` |

The site serves [Three.js 0.180.0](static/vendor/THREE-LICENSE.txt) locally under the MIT license. The variable fonts [Cormorant Garamond](static/fonts/cormorant-garamond-LICENSE.txt) and [Inter](static/fonts/inter-LICENSE.txt) come from `@fontsource-variable/cormorant-garamond` and `@fontsource-variable/inter` under the SIL Open Font License.

## Research branch

See [the held-out policy benchmark](BENCHMARK.md) for reproducible experiments, decision traces and limitations.

### Interactive Policy lab

Start Flask as above and open [chapter 10](http://127.0.0.1:5089/#10), or choose **Chapters → Policy lab**. Select a workload band and a budget of 1–6 units. Press **Run all four**, then browse the cases to compare the order, cost and outcome of each check. The forecast table scrolls horizontally on phones.

The server recomputes decisions on the frozen workloads in benchmark_results/workloads.csv and caches identical comparisons. Budget 4 reproduces the reported experiment. Other budgets are exploratory. POST /api/compare accepts a JSON object with band (light, moderate or elevated) and integer budget. The shared limit is 20 comparisons per minute. Comparisons do not change training records.

**Live simulation** is the default in the website. Each click generates 25 new cases with four configurations each, using a fresh server seed. The 1,600 calibration configurations stay fixed. Each configuration has separate paired low, high and future simulations. All four policies share those outcomes and the same budget. The displayed seed can be replayed locally with policy_lab.simulate_live(band, budget, seed). No live cases are stored. **Benchmark replay** retains the original 500 cases. The API accepts an optional mode of live or benchmark and defaults to benchmark for existing clients.

### 300-run results

Open [Policy Lab → 300-run results](https://cascadecheck.onrender.com/#10-results). This view uses a fixed study of 100 independently seeded Live simulations in each of three bands at budget 4. The study was run locally with the simulator at commit 0d0b9c6. It is separate from the 500-case replay and does not change when visitors run new experiments.

Choose a workload and toggle shared wins. Select a policy in either graph to compare it against a second policy. Ties count once for each first-place policy when shared wins are included. First-place rates use Wilson intervals. Mean Brier scores and paired differences use 20,000 bootstrap samples of 100 complete runs per workload. Intervals are conditional on the simulator and calibration settings.

The dashboard reads static/study.json. CSV downloads under static/study contain the per-run scores and seeds, aggregate estimates and all paired comparisons. Tests in tests/test_study.py recompute the results and 95% intervals from the 300 recorded runs.
