# Assumes the domain's zone is already created in your DO account
# (Networking > Domains) or delegated there via your registrar's
# nameservers -- Terraform manages records within it, not the zone
# creation/delegation itself.
data "digitalocean_domain" "root" {
  name = var.domain
}

resource "digitalocean_record" "app" {
  domain = data.digitalocean_domain.root.name
  type   = "A"
  name   = var.app_subdomain
  value  = digitalocean_droplet.k3s.ipv4_address
  ttl    = 300
}

resource "digitalocean_record" "api" {
  domain = data.digitalocean_domain.root.name
  type   = "A"
  name   = var.api_subdomain
  value  = digitalocean_droplet.k3s.ipv4_address
  ttl    = 300
}
