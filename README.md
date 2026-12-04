# NostalgiaGuesser

A GeoGuessr-style game for nostalgia. You see a photo of an everyday object and guess the year it was made by dragging a year-range slider. A narrower range scores more but risks missing the answer. There is a free daily puzzle, plus Arcade, Survival and head-to-head Duel modes, with stats and leaderboards behind a Pro subscription.

The product is a vehicle for the platform work: a Go API and a Next.js frontend, packaged as containers, shipped to a single-node K3s cluster with GitHub Actions, secrets from Vault, and Prometheus and Grafana for metrics. The infrastructure is defined in Terraform and plain Kubernetes manifests.

## Screenshots

The default look is a darkroom: warm near-black, a cream photo print for each item, and a year ruler instead of a plain slider.

| Guess | Reveal |
| --- | --- |
| ![Desktop guess screen with the year ruler](docs/screenshots/desktop-guess.png) | ![Desktop reveal with the developed print and verdict stamp](docs/screenshots/desktop-reveal.png) |
| ![Desktop results screen](docs/screenshots/desktop-results.png) | ![Desktop leaderboard](docs/screenshots/desktop-leaderboard.png) |

On a phone:

<p>
  <img src="docs/screenshots/mobile-guess.png" width="190" alt="Mobile guess screen">
  <img src="docs/screenshots/mobile-reveal.png" width="190" alt="Mobile reveal">
  <img src="docs/screenshots/mobile-results.png" width="190" alt="Mobile results">
  <img src="docs/screenshots/mobile-leaderboard.png" width="190" alt="Mobile leaderboard">
</p>

These were captured from the real frontend running against a small stand-in API (`docs/screenshots/demo-api.mjs`) that serves made-up players and hand-drawn item art, so no real photos or user data appear. `docs/screenshots/capture.mjs` plays a full daily and saves the images.

## Architecture

```mermaid
flowchart LR
  user([Browser]) -->|HTTPS| traefik

  subgraph droplet["DigitalOcean droplet (Terraform)"]
    subgraph k3s["K3s cluster, namespace nostalgiaguesser"]
      traefik["Traefik ingress<br/>(built into K3s)"]
      web["web<br/>Next.js, 2 replicas"]
      api["api<br/>Go REST API"]
      cron["CronJobs<br/>daily puzzles, duel sweep"]
      prom["Prometheus"]
      graf["Grafana"]
      vault["Vault"]
      eso["External Secrets Operator"]
      secret[("K8s Secret<br/>nostalgiaguesser-secrets")]

      traefik --> web
      traefik --> api
      cron -->|"POST /internal/jobs/*"| api
      prom -->|"scrape /metrics"| api
      graf --> prom
      eso -->|"Kubernetes auth"| vault
      eso --> secret
      secret -.->|envFrom| api
      secret -.->|envFrom| web
    end
  end

  api -->|pgx| supa[("Supabase Postgres + Storage")]
  web -.->|image URLs| supa

  gh["GitHub Actions"] -->|build and push images| ghcr[("GHCR")]
  gh -->|"kubectl apply, set image"| k3s
  ghcr -.->|image pull| k3s
```

Notes on the design:

- The Go API owns every game rule, anti-cheat check (ordered rounds, one daily puzzle per user, server-enforced duel deadlines), the billing flow, admin actions and authentication (magic-link email plus anonymous guest sessions, JWT cookies). It connects to Postgres directly with `pgx`, so application code, not Row Level Security, is the authorization boundary.
- The Next.js app never talks to the database. It calls the API through `src/lib/api/`, and verifies the session cookie locally in `src/proxy.ts` using the same `AUTH_JWT_SECRET` the API signs with.
- Postgres and image storage are hosted on Supabase. The schema is in `supabase/migrations/`.
- The API runs as one replica with a `Recreate` strategy. The duel "opponent locked in" nudge is in-process pub/sub, so a second replica would miss events. Clients also poll, so duels stay correct. Scaling the API needs that hub moved to a shared broker first.

## Repo layout

| Path | Contents |
|---|---|
| `src/` | Next.js 16 app (App Router, React 19, Tailwind 4) |
| `api/` | Go REST API (chi, pgx, Stripe, Prometheus client). Packages under `api/internal/`: `authsvc`, `game`, `duel`, `billing`, `admin`, `jobs`, `metrics`, `storage`, `email` |
| `supabase/` | Migrations, local config and a SQL game-flow test |
| `scripts/` | Node tooling: Wikimedia content ingestion, puzzle generation, admin sync, dev session minter |
| `k8s/` | Manifests: namespace, config, API and web deployments, ingress, CronJobs, `observability/`, `vault/`, `external-secrets/` |
| `infra/terraform/` | DigitalOcean VPC, droplet with K3s via cloud-init, firewall and DNS records |
| `.github/workflows/` | `ci.yml` and `deploy.yml` |
| `Dockerfile`, `api/Dockerfile` | Web and API images |
| `docker-compose.yml` | Run the two containers locally |

## Run locally

You need Node, Go, and Docker (for the Supabase CLI).

```bash
npm install
npm run db:start                        # local Postgres and Storage via the Supabase CLI

cp .env.example .env.local
cp api/.env.example api/.env.local      # AUTH_JWT_SECRET must be identical in both files

npm run api:dev                         # Go API on :8080
npm run dev                             # Next.js on :3001, in a second terminal
```

Open http://localhost:3001. The first visit creates a guest session, so the daily puzzle needs no signup. With no SMTP configured, magic links are written to the API log instead of being emailed.

To load content, run `npm run ingest` (pulls catalogue items from Wikimedia Commons), then `npm run puzzles` (builds upcoming daily puzzles).

Tests and checks:

```bash
npm run lint && npm run typecheck && npm run build   # frontend
npm run api:test                                      # Go unit tests
npm run test:db                                       # SQL game-flow test against local Postgres
```

CI (`ci.yml`) runs `go build`, `go vet` and `go test` for the API, and lint, typecheck and build for the web app, on pull requests and pushes to `main`.

## Deploy

1. **Infrastructure.** `infra/terraform/` creates the VPC, a droplet that installs K3s through cloud-init, a firewall and DNS records for the app and API hosts. It needs your own DigitalOcean token (see `infra/terraform/terraform.tfvars.example` and the README in that directory). The Terraform has not been applied.
2. **Manifests.** Replace `ghcr.io/OWNER/REPO` in the two deployments and the `example.com` hosts in `k8s/ingress.yaml` and `k8s/configmap.yaml`, then apply in order:

   ```bash
   kubectl apply -f k8s/namespace.yaml -f k8s/configmap.yaml
   # secrets: Vault and External Secrets Operator, see k8s/README.md
   kubectl apply -f k8s/api-deployment.yaml -f k8s/web-deployment.yaml -f k8s/ingress.yaml
   kubectl apply -f k8s/cronjob-puzzles.yaml -f k8s/cronjob-duel-sweep.yaml
   kubectl apply -f k8s/observability/
   ```

   `k8s/README.md` covers the Vault install, the one-time init and unseal, and the Kubernetes auth role External Secrets uses. `k8s/secret.example.yaml` is a manual fallback if you skip Vault.
3. **CI/CD.** On every push to `main`, `deploy.yml` builds the API and web images and pushes them to GHCR, tagged with the commit SHA and `latest`. The rollout job runs only when the `DEPLOY_ENABLED` repository variable is `true` and a base64 `KUBE_CONFIG` secret exists.

The two CronJobs call internal API endpoints from inside the cluster with a shared bearer secret (`INTERNAL_JOB_SECRET`): the daily puzzle build at 00:15 and a duel timeout sweep every minute.

Without a cluster, you can validate the manifests with kubeconform:

```bash
docker run --rm -v "$(pwd)/k8s:/k8s" ghcr.io/yannh/kubeconform:latest -summary -ignore-missing-schemas /k8s
```

## Observability

The API exposes Prometheus metrics at `/metrics`:

| Metric | What it tracks |
|---|---|
| `ng_http_requests_total` | Requests by route and status |
| `ng_http_request_duration_seconds` | Request latency histogram |
| `ng_sessions_started_total` | Game sessions started, by mode |
| `ng_guesses_submitted_total` | Guesses, by outcome |
| `ng_duels_joined_total` | Duels joined |

`k8s/observability/` holds a Prometheus deployment that scrapes the API every 15 seconds, a Grafana deployment with the Prometheus data source provisioned, and a dashboard (`dashboard.json`) with request rate, p95 latency, 5xx rate, sessions started, guesses and duels joined.

## Security notes

- **Images:** the API is a static Go binary (`CGO_ENABLED=0`) built in a multi-stage Dockerfile and run from `gcr.io/distroless/static-debian12:nonroot` as the `nonroot` user. The web image runs as a dedicated non-root `nextjs` user.
- **Probes and limits:** the API has readiness (`/readyz`) and liveness (`/healthz`) probes, and its pods have CPU and memory requests and limits, sized to fit one 2 vCPU / 4 GB node.
- **Secrets:** pods read one Secret through `envFrom`. Vault is the source of truth and External Secrets Operator syncs it using Vault's Kubernetes auth, so no static Vault credential sits in the cluster. Real secret manifests, `.env*` files (except the `.example` templates) and Terraform state and variable files are gitignored.
- **Admin tools off the public ingress:** the ingress exposes only the web and API hosts. Grafana, Prometheus and the Vault UI are reached with `kubectl port-forward`.
- **Internal jobs:** `/internal/jobs/*` requires the shared bearer secret.
- **Known gaps:** TLS is not enabled in `ingress.yaml` by default (the file documents the cert-manager path). The Terraform firewall leaves SSH and the K3s API port (6443) open to the internet, with a comment to restrict them to your own IPs. Vault has no auto-unseal, so a pod restart needs a manual unseal.
