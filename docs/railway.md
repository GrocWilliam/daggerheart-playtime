# Deploying on Railway

How the owner runs daggerheart-playtime on [Railway](https://railway.com), built from the repository's `Dockerfile`. Every setting below is made in the Railway dashboard; the repository has no `railway.json` or `railway.toml`.

## Overview

- **App service**: one Railway service built from the `Dockerfile` at the repository root. The container runs `node build` and listens on the `PORT` Railway injects.
- **Data**: the recommended setup keeps the database inside the app service. PGlite (embedded PostgreSQL) writes to `/app/data/pglite`, and that path is a Railway **volume** attached to the app service.
- **Optional database service**: a Railway **Postgres** service can replace PGlite. The app then reads `DATABASE_URL` and needs no volume (see [Data and volume](#data-and-volume)).
- **Public URL**: a generated Railway domain serves HTTPS to the app. The app's `ORIGIN` must be that URL.

## Create the service

1. In the Railway dashboard, choose **New Project**, then **Deploy from GitHub repo** and select this repository (branch `main`). Railway creates one service from it.
   - Without GitHub: from a checkout of the repository, install the Railway CLI, run `railway login`, then `railway init` (new project) and `railway up`. `railway up` uploads the checkout and builds it with the same `Dockerfile`.
2. Open the service's **Settings**, then **Build**, and make sure the builder is **Dockerfile** with the Dockerfile path `Dockerfile` at the repository root (the default). Do not set a custom build or start command: the image already runs `node build`.
3. Add the volume and variables described below before the first successful deploy, or the first start runs without persistent data.

## Settings

Set these on the app service:

- **Healthcheck path**: `/health` (Settings → Deploy). The app answers `200` with `{"status":"ok"}` once the database is ready. Railway waits for this answer before it switches traffic to a new deployment.
- **Networking**: **Generate Domain** under Settings → Networking. This gives the public `*.up.railway.app` address; the port is detected from the `PORT` the app listens on.
- **Restart policy**: **On Failure** (Settings → Deploy).
- **Port**: nothing to set. The app listens on `$PORT`, which Railway injects into the container. Do not set a port number yourself: the image's fallback applies only when `PORT` is unset, and Railway always sets it.

## Variables

Set these in the app service's **Variables** tab. Every variable the application or its build reads is listed; variables only the acceptance tests use are listed as never set.

| Variable | Value on Railway | Why |
|---|---|---|
| `PORT` | leave unset | Railway injects it, and the app (`scripts/postbuild.mjs`) listens on it. A value set by hand would send traffic to a port the container does not serve. |
| `ORIGIN` | `https://${{RAILWAY_PUBLIC_DOMAIN}}` | adapter-node builds the request URL from `ORIGIN`. Behind Railway's proxy the URL would otherwise use the internal host, and `hooks.server.ts` would answer `403` to every form post whose `Origin` is the public domain. |
| `DATABASE_URL` | leave unset (PGlite) | When set, the app uses PostgreSQL through `pg` instead of PGlite. Leave it unset for the recommended setup. With the Postgres service alternative, set it to `${{Postgres.DATABASE_URL}}`. |
| `PGLITE_DATA_DIR` | `/app/data/pglite` | The PGlite data directory (`src/lib/server/db.ts`, default `./data/pglite`). Pointing it at the volume keeps the data across deploys. With the Postgres alternative, leave it unset: it is ignored when `DATABASE_URL` is set. |
| `FORGE_PREBUILT` | never set | Acceptance test runner flag, only read by `tests/acceptance/*/run.sh`. |
| `PLAYWRIGHT_DIR` | never set | Acceptance test runner setting for the Playwright install (`tests/acceptance/support/browser.mjs`). |
| `CHROMIUM_PATH` | never set | Acceptance test runner setting for the Chromium binary. |
| `PW_DIR` | never set | Legacy name for `PLAYWRIGHT_DIR`, read by older acceptance tests only. |

## Data and volume

- The container filesystem is replaced on every deploy, so anything the app writes outside a volume is lost then.
- **Recommended (PGlite)**: attach a volume to the app service with the mount path **`/app/data`** (Settings → Volumes, or the Volumes tab). The image's `WORKDIR` is `/app`, so the app writes its database to `/app/data/pglite` given `PGLITE_DATA_DIR=/app/data/pglite`. Keep the app at one replica: a volume is attached to one running instance.
- **Alternative (Railway Postgres)**: add a **Postgres** service to the project and set the app's `DATABASE_URL` to `${{Postgres.DATABASE_URL}}`. Railway keeps the data in the Postgres service, so the app service needs no volume and `PGLITE_DATA_DIR` stays unset. The app runs its migrations at startup in either case.
- Back up the volume or the Postgres service from Railway before a risky change; the app has no export of its own.

## Deploy an update

- A push to `main` redeploys the service: Railway builds the new `Dockerfile`, waits for `/health` to answer `200`, then switches traffic. The previous deployment keeps serving until then.
- Read the logs from a terminal with the Railway CLI (`railway login`, `railway link` once, then):

  ```sh
  railway logs
  ```

  This shows the runtime logs of the latest successful deployment. Add `--build` (or `-b`) to see the build output of the Dockerfile instead, for example `railway logs --build` when a deploy fails before it starts. The same logs are in the dashboard under **Deployments**.
- **Roll back**: in the dashboard, open **Deployments**, choose the last good deployment, and select **Redeploy**. That rebuilds nothing; it starts the chosen version again on the same volume.

## Troubleshooting

- **Deploy stays on "Healthcheck failed" or times out.** The first start runs the database migrations, which can take over a minute with PGlite on a small instance. Raise the healthcheck timeout in Settings → Deploy, then redeploy. If `railway logs` shows `database initialization failed`, read the error after it: a `DATABASE_URL` that does not connect is the usual cause.
- **Data is gone after a redeploy.** The volume is missing or mounted elsewhere. Check Settings → Volumes: the mount path must be exactly `/app/data`, and `PGLITE_DATA_DIR` must be `/app/data/pglite`. Data written before the fix is not recovered by a new volume.
- **Every form post (Save, Add, Roll…) answers `403` "Cross-site form submissions are forbidden".** `ORIGIN` is missing or is not the public URL. Set `ORIGIN` to `https://${{RAILWAY_PUBLIC_DOMAIN}}` and redeploy; the domain must be the one under Settings → Networking.
- **The service shows "Application failed to respond" or the healthcheck never passes, with the app logging that it listens on 8080 while Railway routes to another port.** A `PORT` value was set by hand. Delete the `PORT` variable so Railway injects its own, then redeploy.
