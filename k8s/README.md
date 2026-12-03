# K8s manifests

Targets a single-node K3s cluster (Traefik ingress ships built in — no separate controller to install).

## Apply order

```bash
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/configmap.yaml
# secrets: see "Secrets (Vault + External Secrets Operator)" below
kubectl apply -f k8s/api-deployment.yaml
kubectl apply -f k8s/web-deployment.yaml
kubectl apply -f k8s/ingress.yaml
kubectl apply -f k8s/cronjob-puzzles.yaml
kubectl apply -f k8s/cronjob-duel-sweep.yaml
kubectl apply -f k8s/observability/
```

Before applying, replace `ghcr.io/OWNER/REPO` in `api-deployment.yaml` / `web-deployment.yaml`
with your actual GHCR path, and the `example.com` hosts in `ingress.yaml`/`configmap.yaml`
with your real domain.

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

kubectl apply -f k8s/external-secrets/cluster-secret-store.yaml
kubectl apply -f k8s/external-secrets/external-secret.yaml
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

`.github/workflows/deploy.yml` builds and pushes both images to GHCR on every push to `main`,
then (only once the `DEPLOY_ENABLED` repo variable is `true` and a `KUBE_CONFIG` secret —
base64-encoded kubeconfig for the cluster — is set) applies these manifests and rolls the
image tag forward.

## Validating manifests without a live cluster

```bash
docker run --rm -v "$(pwd)/k8s:/k8s" ghcr.io/yannh/kubeconform:latest -summary -ignore-missing-schemas /k8s
```

## Notes

- `api` runs a single replica (`Recreate` strategy): the duel "opponent locked in" nudge
  (`api/internal/duel/broadcast.go`) is in-process pub/sub, so a second replica would miss
  nudges published on the other pod. The 1.5s poll each duel client already runs is what
  actually keeps duels correct, so this is a latency-only tradeoff, not a correctness one —
  scaling `api` past 1 replica just needs that hub moved to a shared broker (Redis pub/sub)
  first.
- `web` is stateless and scales freely (`replicas: 2` here, raise as needed).
- TLS isn't wired up in `ingress.yaml` by default — see the comments in that file for the
  cert-manager path, or terminate TLS at a load balancer in front of the cluster instead
  (see `infra/terraform`).
- Resource budget: `web`(×2) + `api` + Prometheus + Grafana + Vault + ESO is 7 pods on one
  `s-2vcpu-4gb` droplet. Every request/limit above is deliberately small (mirrors the
  Prometheus/Grafana sizing in `k8s/observability/`) to fit; if pods start getting evicted,
  that's the first place to look before reaching for a bigger droplet.
