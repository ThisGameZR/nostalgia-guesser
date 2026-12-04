# NGApiDown / NGApiMetricsMissing

Prometheus cannot scrape `api:8080/metrics` (down for 2 minutes), or the target has vanished from the config (5 minutes).

## Check

```bash
kubectl -n nostalgiaguesser get pods -l app=api
kubectl -n nostalgiaguesser describe pod -l app=api      # events: OOMKilled, probe failures, image pull
kubectl -n nostalgiaguesser logs deploy/api --tail=100   # JSON lines; look for "fatal"
kubectl -n nostalgiaguesser get endpoints api            # empty = no ready pod
```

## Likely causes

| Sign | Cause | Fix |
|---|---|---|
| `CrashLoopBackOff`, log `fatal` with a config error | Missing or wrong key in `nostalgiaguesser-secrets` | Check the External Secret: `kubectl -n nostalgiaguesser get externalsecret`. If it errors, Vault is probably sealed (below). |
| Pod `Running` but not `Ready` | Database unreachable, `/readyz` fails | Check Supabase status and the `DATABASE_URL`. The pod stays out of the Service until Postgres answers. |
| `OOMKilled` | Memory limit (128Mi) too low for current load | Raise the limit in `k8s/base/api-deployment.yaml`; check the dashboard for growth first. |
| `ImagePullBackOff` | Bad tag or GHCR outage | `kubectl -n nostalgiaguesser rollout undo deploy/api` |
| Pod healthy, target still down | NetworkPolicy blocks Prometheus | `kubectl -n nostalgiaguesser get netpol`; the `api-ingress` policy must allow `app=prometheus`. |
| `NGApiMetricsMissing` only | Prometheus config not loaded | `kubectl -n nostalgiaguesser rollout restart deploy/prometheus` and check its logs. |

Vault sealed (after a node reboot): `kubectl -n nostalgiaguesser exec -it vault-0 -- vault operator unseal`, three times with different keys.

## Recover and confirm

A bad release: `kubectl -n nostalgiaguesser rollout undo deploy/api`. Confirm `up{job="api"}` is 1 in Prometheus and the alert clears after the next evaluation.
