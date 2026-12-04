#!/usr/bin/env bash
# Renders every overlay, schema-checks the output (including CRDs for
# cert-manager, External Secrets and Argo CD), then checks and unit-tests the
# Prometheus rules. Needs kubectl, kubeconform and promtool on PATH.
# CI runs this same script (.github/workflows/ci.yml, job "Kubernetes").
set -euo pipefail
cd "$(dirname "$0")"

CRDS='https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json'
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT

for overlay in overlays/*/; do
  name="$(basename "$overlay")"
  echo "== kustomize build $name"
  kubectl kustomize "$overlay" > "$out/$name.yaml"
done

echo "== kubeconform"
kubeconform -strict -summary -schema-location default -schema-location "$CRDS" \
  "$out"/*.yaml argocd/application.yaml

echo "== promtool"
promtool check rules observability/rules/slo-recording.yaml observability/rules/alerts.yaml
promtool test rules observability/rules/tests.yaml
