# NGApiAvailabilityFastBurn / NGApiAvailabilitySlowBurn

The API is returning 5xx responses faster than the 99.5% availability SLO allows.

- **Fast burn (page):** more than 7.2% of requests failed over 1 h and 5 m. At this rate the 30 day budget is gone in about two days.
- **Slow burn (ticket):** more than 3% failed over 6 h and 30 m. Not urgent now, but it will use the budget within a few days.

## Find where the errors are

In Grafana (`kubectl -n nostalgiaguesser port-forward svc/grafana 3000:3000`), open the NostalgiaGuesser API dashboard: "5xx error rate" by route shows whether one endpoint or everything is failing. In Prometheus:

```promql
topk(5, sum by (route) (rate(ng_http_requests_total{status=~"5.."}[10m])))
```

Then read the logs (the access log has `status` and `path`):

```bash
kubectl -n nostalgiaguesser logs deploy/api --since=15m | grep '"level":"ERROR"'
```

## Likely causes

| Sign | Cause | Fix |
|---|---|---|
| Started right after a deploy | Bad release | `kubectl -n nostalgiaguesser rollout undo deploy/api` |
| Errors on every route that touches the database | Postgres (Supabase) down, pool exhausted, or credentials rotated | Check Supabase status; `/readyz` will also be failing. |
| Errors on one route only | Code bug or a failing third party (Stripe, SMTP, Supabase Storage) | Check that route's handler and the upstream service status. |
| Errors only on `/internal/jobs/*` | `INTERNAL_JOB_SECRET` mismatch between Vault and the CronJob | Check the External Secret sync. |

## Confirm

The 5m error ratio (`ng:http_error_ratio:rate5m`) drops below 0.072 and the alert resolves after its next evaluations. Note what happened and how much budget it used: `1 - avg_over_time(ng:http_error_ratio:rate5m[30d]) / 0.005`.
