# NGApiLatencyFastBurn / NGApiLatencySlowBurn

More than 1% of requests are slower than 500 ms, faster than the latency SLO allows.

- **Fast burn (page):** more than 14.4% of requests were slow over 1 h and 5 m.
- **Slow burn (ticket):** more than 6% were slow over 6 h and 30 m.

The SSE route `/duels/{id}/events` is excluded: it is a long-lived stream.

## Find the slow part

```promql
histogram_quantile(0.95, sum by (le, route) (rate(ng_http_request_duration_seconds_bucket[10m])))
```

Check whether one route or all are slow, whether the request rate jumped (`ng:http_requests:rate5m`), and CPU throttling:

```bash
kubectl -n nostalgiaguesser top pod
kubectl -n nostalgiaguesser describe pod -l app=api | grep -A3 "Limits"
```

## Likely causes

| Sign | Cause | Fix |
|---|---|---|
| API CPU at its 250m limit | Throttled by the CPU limit | Raise the limit in `k8s/base/api-deployment.yaml`; the node has 2 vCPUs. |
| All DB-backed routes slow, CPU low | Slow queries or Supabase latency or region distance | Check Supabase dashboards for slow queries; compare with `/readyz` ping time. |
| One route slow after a deploy | Regression in that handler | `kubectl -n nostalgiaguesser rollout undo deploy/api` |
| Traffic spike | Real load, or a bot | Check the request-rate panel; web scales on its own (HPA), the API does not. |
| Node under pressure | Prometheus, Vault and the app share 2 vCPUs | `kubectl top node`; see the resource budget note in `k8s/README.md`. |

## Confirm

`ng:http_slow_ratio:rate5m` falls below 0.144 and the alert resolves.
