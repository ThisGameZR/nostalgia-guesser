variable "do_token" {
  description = "DigitalOcean API token (env var DIGITALOCEAN_TOKEN also works, via TF_VAR_do_token)."
  type        = string
  sensitive   = true
}

variable "region" {
  description = "DigitalOcean region slug."
  type        = string
  default     = "nyc3"
}

variable "droplet_size" {
  description = "Droplet size slug. s-2vcpu-4gb (~$24/mo) comfortably runs K3s + this app for the MVP/growth phase per the <$50/mo budget; s-1vcpu-2gb (~$12/mo) works for early testing but K3s itself wants >=2GB RAM."
  type        = string
  default     = "s-2vcpu-4gb"
}

variable "ssh_key_fingerprints" {
  description = "Fingerprints of SSH keys (already uploaded to your DO account) to grant access to the droplet."
  type        = list(string)
}

variable "domain" {
  description = "Root domain already managed as a DigitalOcean DNS zone (e.g. nostalgiaguesser.com)."
  type        = string
}

variable "app_subdomain" {
  description = "Subdomain the Next.js app is served on."
  type        = string
  default     = "@"
}

variable "api_subdomain" {
  description = "Subdomain the Go API is served on -- must be a distinct origin from app_subdomain for the cookie-based auth design (see src/lib/api/client.ts)."
  type        = string
  default     = "api"
}
