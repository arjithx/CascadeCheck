# Publish CascadeCheck on Render

**Local package · proposed deployment for My Workspace**

The package includes [render.yaml](render.yaml). No repository was connected, no paid resources were created, and there is no public URL yet. You can run the app locally using the [README](README.md) without paying Render.

## Review the monthly cost

| Service | Proposed configuration | Estimated USD/month |
| --- | --- | ---: |
| Python web service | One instance, 0.5 CPU, 512 MB memory | $7.00 |
| Persistent disk | 1 GB at `/var/data` | $0.25 |
| **Estimated extra cost** | **One full month** | **$7.25** |

The Blueprint uses `starter`, the supported [plan alias](https://render.com/docs/compute-plans) for `0.5c-512mb`. This estimate excludes taxes, any separate workspace charges and usage beyond included allowances. Check [Render pricing](https://render.com/pricing) and the actual changes shown in the dashboard before you agree to pay.

The app uses Flask with one Gunicorn worker and four threads. All visitors to this deployment share one SQLite file at `/var/data/cascade.sqlite3`. The hosted database starts empty. Runs on your computer stay on your computer. The service needs a [paid persistent disk](https://render.com/docs/disks) to keep results through restarts. A disk limits the service to one instance and means deploys briefly interrupt access.

## 1. Put the source on GitHub

1. Extract a fresh copy of `CascadeCheck.zip`. Open the folder containing `app.py` and `render.yaml`.
2. Sign in to GitHub and [create a repository](https://github.com/new) named `cascadecheck`. Choose **Private**, leave the initialization options empty, then choose **Create repository**. A private source repository can still serve a public website.
3. In the empty repository, click **uploading an existing file**. If GitHub already shows a file list, choose **Add file → Upload files**. Drag the **contents** of the extracted folder into the upload area. Include `static` and its subfolders, all Python files, `requirements.txt`, `render.yaml`, the tests and documentation. Exclude local databases, environments, caches and credentials. [GitHub upload instructions](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository)
4. Enter a short message such as “Add CascadeCheck” and choose **Commit changes**. Verify that the repository's top level shows `render.yaml`, `requirements.txt`, `app.py` and the `static` folder side by side. A ZIP or a single enclosing folder at the top level will prevent this setup from working.

## 2. Preview the Blueprint

1. Sign in to the [Render dashboard](https://dashboard.render.com/) and switch to **My Workspace**.
2. Choose **New → Blueprint**. Connect GitHub if prompted and allow access to your new repository. Click **Connect** beside `cascadecheck`.
3. Name the Blueprint `cascadecheck`, choose the branch containing the files (usually `main`) and keep the Blueprint path set to `render.yaml`. Render reads its build and start commands from this file. No API key is needed.
4. Review the proposed changes. Expect one **new** paid web service with a 1 GB disk and the costs above. Stop if Render proposes changes to unrelated services or lists unexpected fees. The file passed a local check against the [public Render schema](https://render.com/schema/render.yaml.json). The dashboard will check the actual workspace configuration.

**For review only, stop here.** The next step creates billable resources. See the [Render Blueprint guide](https://render.com/docs/infrastructure-as-code) for details on automatic updates from future commits.

## 3. Deploy when ready

1. If you approve the cost, complete any billing prompt and select **Deploy Blueprint**. Open the new web service and watch its deploy logs until its status is **Live**.
2. Copy the HTTPS address shown on the service page. [Render web services](https://render.com/docs/web-services) include a public domain and managed TLS. Open that address in a browser, then append `/health` to verify the service responds. Use the main HTTPS address to share the app.
3. Before sharing, open **Test lab** and run the batch of 100 simulations. Open **Model lab** and train. Note the number of runs and the model version.
4. On the service's **Deploys** page, choose **Manual Deploy → Restart service**. Wait for **Live** again. Open the same site in a private browser window or on a phone. Confirm the run count and saved model version survived. [Render restart instructions](https://render.com/docs/deploys#restarting-a-service)
5. If data disappears, pause sharing. Verify the **Disk** mount is `/var/data` and **Environment** shows `CASCADE_DB=/var/data/cascade.sqlite3`. Correct any mismatch in the Blueprint and repeat the check.

Anyone with the public URL can add simulated runs and train versions. The app provides no public delete action. Keep a separate backup of valuable data with the [SQLite online backup API](https://www.sqlite.org/backup.html) before replacing a disk or removing a service. A persistent disk alone does not protect against accidental deletion.
