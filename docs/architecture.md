# Architecture and platform decisions

NostalgiaGuesser runs as a Next.js app and a Go API on a single-droplet K3s cluster. Postgres and image storage stay on Supabase. This page covers the platform side: how it is laid out, and why. The infrastructure has been validated but never applied to a real cluster (see "What has and hasn't been verified").

## Overview

```mermaid
flowchart LR
  user([Browser]) -->|HTTPS 443| fw{{DO firewall<br/>80/443 public<br/>22, 6443 admin CIDR only}}
  fw --> traefik

  subgraph droplet [DigitalOcean droplet - K3s v1.32, one node]
    traefik[Traefik ingress<br/>kube-system]
    subgraph ns [namespace nostalgiaguesser - default-deny NetworkPolicies]
      web[web x2-4<br/>Next.js, HPA]
      api[api x1<br/>Go]
      jobs[CronJobs<br/>puzzles, duel-sweep]
      prom[Prometheus<br/>rules + SLO alerts]
      graf[Grafana<br/>dashboards as code]
      vault[Vault]
      eso[External Secrets]
    end
    cm[cert-manager<br/>Let's Encrypt HTTP-01]
  end

  traefik -->|app host| web
  traefik -->|api host| api
  web -->|API_INTERNAL_URL| api
  jobs -->|bearer secret| api
  prom -->|scrape /metrics| api
  graf --> prom
  eso -->|k8s auth| vault
  eso -.->|syncs Secret| api
  cm -.->|issues cert| traefik
  api --> supa[(Supabase<br/>Postgres + Storage)]
  api --> ext[Stripe, SMTP]
  tf[Terraform] -.->|droplet, VPC, firewall, DNS| droplet
  gha[GitHub Actions] -->|image push, cosign sign| ghcr[(GHCR)]
  gha -->|kubectl apply -k| droplet
  argo[Argo CD, optional] -.->|pulls k8s/overlays/prod| droplet
```

## Repository layout

| Path | What it holds |
|---|---|
| `infra/terraform/` | VPC, droplet (K3s via cloud-init), firewall, DNS records |
| `k8s/base/` | Deployments, Services, HPA, PDB, Ingress, CronJobs, NetworkPolicies |
| `k8s/overlays/prod/` | Base plus observability, External Secrets, cert-manager issuers/certificate, TLS on the Ingress, image tags |
| `k8s/overlays/local/` | Base plus observability over plain HTTP, for a throwaway cluster |
| `k8s/observability/` | Prometheus, Grafana, SLO recording rules, alerts, rule unit tests, dashboard JSON |
| `k8s/argocd/` | Argo CD `Application` pointing at the prod overlay |
| `docs/runbooks/` | One page per alert |

## Decisions

### ADR 1: K3s on one droplet, not managed Kubernetes

**Context.** The product has one operator and a budget under $50 a month. DigitalOcean's managed control plane would be free, but worker nodes and a load balancer are billed on top, which does not fit that budget.
**Decision.** One droplet running K3s. Traefik, CoreDNS, metrics-server and the network policy controller ship with it.
**Consequences.** No node-level redundancy: a droplet reboot is an outage of a few minutes. That is why replicas and PDBs are sized for pod-level failures (rollouts, crashes), not node loss. Moving to a multi-node cluster later changes Terraform and adds a `topologySpreadConstraints` block; the manifests need no restructuring.

### ADR 2: Kustomize base and overlays, with kubectl and Argo CD both supported

**Context.** The manifests were a flat directory applied by hand, with `OWNER/REPO` and `example.com` placeholders to edit in place.
**Decision.** `base/` holds environment-neutral manifests. Overlays add what differs: TLS, Vault/External Secrets and cert-manager resources in `prod`; plain HTTP in `local`. Images are rewritten in the overlay's `images:` block.
Two deployment paths read the same overlay:
- **kubectl (default).** `deploy.yml` builds, signs and pushes images, then runs `kubectl apply -k k8s/overlays/prod` and pins the tag with `kubectl set image`. It stays disabled until `DEPLOY_ENABLED=true`.
- **Argo CD (option).** `k8s/argocd/application.yaml` syncs the prod overlay automatically with prune and self-heal. The image tag is then whatever `newTag` says in the overlay, so a release is a commit that bumps it.

**Consequences.** Run one path, not both: `kubectl set image` drifts from Git and Argo CD's self-heal would revert it. Helm was rejected for the app itself: there is one deployment target and no templating that Kustomize patches can't express.

### ADR 3: TLS with cert-manager and HTTP-01 through Traefik

**Decision.** A `ClusterIssuer` for Let's Encrypt (staging and production) and one `Certificate` covering both hosts. The Ingress references the resulting Secret. HTTP to HTTPS redirect is done at the Traefik entrypoint through a `HelmChartConfig` that cloud-init drops into K3s's auto-deploy directory.
**Why HTTP-01.** The DNS zone is on DigitalOcean, so DNS-01 would work, but it needs an API token with DNS write access stored in the cluster. HTTP-01 needs only port 80, which the firewall already opens. The trade-off is that wildcard certificates are not possible; the app needs two hostnames.
**Consequences.** cert-manager is a prerequisite installed with Helm (see `k8s/README.md`), so the prod overlay will not apply on a cluster without its CRDs.

### ADR 4: The API runs one replica; only web autoscales

The duel "opponent locked in" nudge is in-process pub/sub (`api/internal/duel/broadcast.go`). A second API pod would miss nudges published on the other. Clients also poll every 1.5 seconds, so this costs latency, not correctness. Until the hub moves to a shared broker, `api` is a single replica with a `Recreate` strategy, and `web` has an HPA (2 to 4 replicas, 75% CPU).
To limit the downtime of a rollout, the API fails `/readyz` on SIGTERM, waits five seconds for the Service to drop the pod, then ends open SSE streams and shuts the server down within a 30 second grace period.

### ADR 5: Disruption budgets only where they can work

`web` has a PDB with `minAvailable: 1`. `api` has none: with one replica, `minAvailable: 1` would block `kubectl drain` indefinitely, and `maxUnavailable: 1` would not protect anything. The honest position is that a drain interrupts the API for a few seconds, and ADR 1 accepts that.

### ADR 6: Observability without Alertmanager or the Prometheus Operator

**Decision.** One Prometheus Deployment loads rule files from a ConfigMap. The rules are plain Prometheus rule groups rather than `PrometheusRule` objects: the operator's CRDs are not installed, and the same `groups:` block drops into a `PrometheusRule` unchanged if the stack moves to kube-prometheus-stack.
Plain files also let `promtool test rules` unit-test the alerts in CI (`k8s/observability/rules/tests.yaml`), which is how the burn-rate expressions are known to fire and, as importantly, to stay quiet.
**SLOs.** Availability: 99.5% of requests are not 5xx. Latency: 99% of requests finish under 500 ms. Probe, scrape and SSE routes are excluded. Alerts follow the multi-window multi-burn-rate scheme: 14.4x over 1 h confirmed by 5 m pages; 6x over 6 h confirmed by 30 m opens a ticket. The fast alerts also need about 36 requests in the last hour so a quiet night cannot page on one failed request.
**Known gaps.** There is no Alertmanager, so alerts are visible in the Prometheus and Grafana UIs but nothing notifies the owner. The TSDB is on an `emptyDir` (15 days or 1 GB retention), so history is lost if the pod moves. Adding Alertmanager with a webhook or email receiver is the first follow-up.

### ADR 7: Default-deny NetworkPolicies and a hardened pod baseline

Every pod runs as a non-root numeric UID with a read-only root filesystem, all capabilities dropped, no privilege escalation, the `RuntimeDefault` seccomp profile and no service account token. The namespace denies all ingress and egress by default; each flow (Traefik to web, web to api, api to the internet minus private ranges, Prometheus to api, and so on) has its own small allow-list. The API may reach only public addresses on the ports its dependencies use (Supabase 5432/6543/443, SMTP 465/587), which keeps a compromised API pod away from other pods, the Services and the VPC.

### ADR 8: Terraform firewall and state

SSH and the K3s API (6443) are reachable only from `admin_cidrs`, a required variable that rejects `0.0.0.0/0`. State is not in git (`*.tfstate` and `.terraform/` are ignored); `backend.tf.example` shows a DigitalOcean Spaces backend for shared use. K3s is pinned with `k3s_version` so a rebuilt droplet matches what the manifests were tested against.

### ADR 9: Supply chain checks in CI

CI runs `govulncheck`, builds both images and scans them with Trivy (SARIF into the Security tab), validates the rendered manifests with kubeconform, runs `terraform fmt`, `validate` and `tflint`, and unit-tests the alert rules. Release images are built with a layer cache and signed with cosign using GitHub's OIDC identity (keyless). Dependabot covers Go modules, npm, Actions, Dockerfiles and Terraform providers.
Trivy reports but does not fail the build: an unfixed base-image CVE should not block an unrelated pull request. Actions are pinned to major versions, not commit SHAs; Dependabot keeps them current and the workflows stay readable. Pinning to SHAs is the next step if third-party actions grow.

## What has and hasn't been verified

Checked locally and in CI: Go build, vet and tests; `govulncheck`; every overlay renders with `kustomize`; all rendered manifests (including the cert-manager, External Secrets and Argo CD custom resources) pass kubeconform in strict mode; Prometheus rules pass `promtool check` and the unit tests; Terraform passes `fmt`, `validate` and `tflint`.
Not checked against a live cluster: the NetworkPolicies (in particular the Vault and External Secrets ones, whose label selectors follow the upstream Helm charts), the TLS issuance flow, the Argo CD sync, and the Terraform apply.
