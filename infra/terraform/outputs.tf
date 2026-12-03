output "droplet_ipv4" {
  value = digitalocean_droplet.k3s.ipv4_address
}

output "app_url" {
  value = "https://${var.app_subdomain == "@" ? var.domain : "${var.app_subdomain}.${var.domain}"}"
}

output "api_url" {
  value = "https://${var.api_subdomain}.${var.domain}"
}

output "ssh_command" {
  value = "ssh root@${digitalocean_droplet.k3s.ipv4_address}"
}
