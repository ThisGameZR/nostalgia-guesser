# Terraform (DigitalOcean)

Provisions the droplet K3s runs on, plus DNS records for the app and API subdomains. Written
and validated (`terraform validate`, `terraform fmt`) but **never applied** here — that step
needs your own DigitalOcean API token, and costs real money.

## What this creates

- A VPC and an Ubuntu 24.04 droplet (`droplet_size`, default `s-2vcpu-4gb` / ~$24/mo) with
  K3s installed via cloud-init on first boot (`cloud-init.yaml`).
- A firewall that opens 80/443 to everyone and 22 (SSH) and 6443 (K3s API) only to
  `admin_cidrs`. That variable is required and rejects `0.0.0.0/0`.
- `A` records for `app_subdomain` and `api_subdomain` under an existing DO-managed domain
  zone, pointed at the droplet's IP.

Deliberately **not** created here: a managed Postgres instance (this project keeps using the
existing Supabase-hosted Postgres — see the migration context in `supabase/migrations/`) and
a Cloudflare R2 bucket (image storage stays on Supabase Storage for now; an R2 migration is a
documented follow-up, not built this round).

## Using it

```bash
cd infra/terraform
cp terraform.tfvars.example terraform.tfvars   # fill in your DO token, SSH key fingerprint(s), domain, admin_cidrs
terraform init
terraform plan
terraform apply
```

After `apply`:

```bash
ssh root@$(terraform output -raw droplet_ipv4) cat /etc/rancher/k3s/k3s.yaml
```

Swap `127.0.0.1` in that file for the droplet's public IP, save it as your local kubeconfig
(or a new context), then follow `k8s/README.md` to deploy the app. Base64 the same file into
the `KUBE_CONFIG` GitHub secret to let `.github/workflows/deploy.yml` deploy automatically.

## State

`terraform.tfstate` and `.terraform/` are gitignored. For shared use, copy `backend.tf.example`
to `backend.tf` to keep state in a DigitalOcean Spaces bucket.

## Validating without applying

CI runs these on every pull request (`.github/workflows/ci.yml`, job "Terraform"):

```bash
terraform fmt -check -recursive
terraform init -backend=false
terraform validate
tflint
```
