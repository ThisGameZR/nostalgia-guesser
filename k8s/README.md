# K8s manifests

Targets a single-node K3s cluster (Traefik ingress ships built in — no separate controller to install).

## Layout

```
k8s/
  base/            app manifests: Deployments, Services, HPA, PDB, Ingress, CronJobs, NetworkPolicies
  observability/   Prometheus, Grafana, SLO rules and alerts, dashboard JSON
  external-secrets/ Vault-backed Secret sync (ClusterSecretStore, ExternalSecret)
  overlays/prod/   base + all of the above + cert-manager issuers + TLS on the Ingress
  overlays/local/  base + observability over HTTP, for a throwaway cluster
  argocd/          Argo CD Application for the prod overlay
```

`docs/architecture.md` explains the decisions; `docs/runbooks/` has a page per alert.

## Deploy

Before the first apply, replace `nostalgiaguesser.example.com` (in `base/ingress.yaml`,
`base/configmap.yaml`, `overlays/prod/ingress-tls.yaml` and `overlays/prod/cert-manager.yaml`)
with your domain, and set the Let's Encrypt `email` in `overlays/prod/cert-manager.yaml`.

Install the prerequisites once. The prod overlay needs their CRDs, so these come first:

```bash
helm repo add jetstack https://charts.jetstack.io
helm install cert-manager jetstack/cert-manager -n cert-manager --create-namespace --set crds.enabled=true
kubectl create namespace nostalgiaguesser
# Vault and External Secrets: see "Secrets" below
```

Then:

```bash
kubectl apply -k k8s/overlays/prod
```

Test with the staging issuer first: set `issuerRef.name` to `letsencrypt-staging` in
`overlays/prod/cert-manager.yaml`, confirm `kubectl -n nostalgiaguesser get certificate`
reports `Ready`, then switch back to `letsencrypt-prod`.

For a throwaway cluster without cert-manager or Vault, use `k8s/overlays/local` and create
the Secret by hand from `secret.example.yaml`.

### GitOps with Argo CD (alternative)

Install Argo CD, then `kubectl apply -f k8s/argocd/application.yaml`. It syncs
`overlays/prod` automatically. Release by committing a new `newTag` under `images:` in
`overlays/prod/kustomization.yaml`. Do not also enable the `kubectl` deploy job
(`DEPLOY_ENABLED`): the two would fight.

## Secrets (Vault + External Secrets Operator)

`api`/`web` read secrets the same way regardless of how they get populated: a plain K8s
`Secret` named `nostalgiaguesser-secrets`, via `envFrom.secretRef`. The primary path keeps
that Secret populated automatically from HashiCorp Vault through the **External Secrets
Operator (ESO)**, so the actual values live in Vault (with a real UI and history) instead of
a gitignored file — `k8s/secret.example.yaml` still exists as a manual fallback if you'd
rather skip Vault.

```bash
helm repo add hashicorp https://helm.releases.hashicorp.com
helm repo add external-secrets https://charts.external-secrets.io
helm repo update

helm install vault hashicorp/vault -n nostalgiaguesser -f k8s/vault/values.yaml
helm install external-secrets external-secrets/external-secrets \
  -n nostalgiaguesser -f k8s/external-secrets/values.yaml
```

One-time Vault setup (Vault starts **sealed** — nothing works until this runs):

```bash
kubectl exec -it -n nostalgiaguesser vault-0 -- vault operator init
# save the 5 unseal keys and initial root token somewhere outside git (a password manager) --
# this output is shown exactly once.

kubectl exec -it -n nostalgiaguesser vault-0 -- vault operator unseal   # run 3x with 3 different unseal keys
```

Then, authenticated as that root token (`kubectl exec -it -n nostalgiaguesser vault-0 -- vault login`),
let ESO authenticate via Vault's Kubernetes auth method instead of a static credential:

```bash
kubectl exec -it -n nostalgiaguesser vault-0 -- sh -c '
  vault secrets enable -path=secret kv-v2
  vault auth enable kubernetes
  vault write auth/kubernetes/config kubernetes_host=https://kubernetes.default.svc
  vault policy write nostalgiaguesser-read - <<EOF
path "secret/data/nostalgiaguesser" { capabilities = ["read"] }
EOF
  vault write auth/kubernetes/role/external-secrets \
    bound_service_account_names=external-secrets \
    bound_service_account_namespaces=nostalgiaguesser \
    policies=nostalgiaguesser-read ttl=1h
'

# cluster-secret-store.yaml and external-secret.yaml are part of overlays/prod,
# so `kubectl apply -k k8s/overlays/prod` creates them.
```

Populate the actual values through Vault's UI — kept **off the public Ingress on purpose**
(same as Grafana/Prometheus below), reachable only via:

```bash
kubectl port-forward -n nostalgiaguesser svc/vault 8200:8200
# open http://localhost:8200/ui, log in with the root token, and create a secret
# at path secret/nostalgiaguesser with the keys listed in k8s/secret.example.yaml
```

Once that secret exists in Vault, ESO creates/refreshes `nostalgiaguesser-secrets`
automatically (every hour, or immediately after editing the `ExternalSecret`) — no further
`kubectl apply` needed when a value changes, just edit it in the Vault UI.

**The unseal tradeoff**: there's no cloud KMS configured for auto-unseal, so if the Vault pod
restarts (node reboot, `helm upgrade`, etc.) it comes back **sealed** and ESO's syncs start
failing until someone runs `vault operator unseal` again with the saved keys. Fine for a
solo-operator project; worth knowing before it surprises you.

## CI/CD

`.github/workflows/deploy.yml` builds and pushes both images to GHCR on every push to `main`
(with a layer cache) and signs them with cosign using GitHub's OIDC identity. Then, only once
the `DEPLOY_ENABLED` repo variable is `true` and a `KUBE_CONFIG` secret (base64-encoded
kubeconfig for the cluster) is set, it runs `kubectl apply -k k8s/overlays/prod` and rolls the
image tag forward. `ci.yml` validates everything in this directory on every pull request.

## Validating without a live cluster

`k8s/validate.sh` renders every overlay, checks the output with kubeconform (including the
cert-manager, External Secrets and Argo CD CRDs), and runs `promtool check rules` plus the
alert unit tests. It needs `kubectl`, `kubeconform` and `promtool` on your PATH, and CI
runs the same script.

## Notes

- `api` runs a single replica (`Recreate` strategy): the duel "opponent locked in" nudge
  (`api/internal/duel/broadcast.go`) is in-process pub/sub, so a second replica would miss
  nudges published on the other pod. The 1.5s poll each duel client already runs is what
  actually keeps duels correct, so this is a latency-only tradeoff, not a correctness one —
  scaling `api` past 1 replica just needs that hub moved to a shared broker (Redis pub/sub)
  first.
- `web` is stateless and an HPA keeps it between 2 and 4 replicas (75% CPU).
- TLS comes from cert-manager in the prod overlay; the HTTP to HTTPS redirect is set up at the
  Traefik entrypoint by cloud-init (`infra/terraform/cloud-init.yaml`).
- Every pod runs non-root with a read-only root filesystem, dropped capabilities and the
  default seccomp profile, and the namespace is default-deny (`base/networkpolicies.yaml`,
  plus a policy file each in `observability/` and `external-secrets/`).
- Prometheus and Grafana are reachable only with `kubectl port-forward`. Alerts are visible in
  Prometheus; there is no Alertmanager yet (docs/architecture.md, ADR 6).
- Resource budget: `web`(×2) + `api` + Prometheus + Grafana + Vault + ESO is 7 pods on one
  `s-2vcpu-4gb` droplet. Every request/limit above is deliberately small (mirrors the
  Prometheus/Grafana sizing in `k8s/observability/`) to fit; if pods start getting evicted,
  that's the first place to look before reaching for a bigger droplet.
