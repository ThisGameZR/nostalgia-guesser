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

variable "admin_cidrs" {
  description = "CIDR blocks allowed to reach SSH (22) and the K3s API (6443), e.g. [\"203.0.113.7/32\"]. Required: there is deliberately no default, so the firewall can never be opened to the world by omission."
  type        = list(string)

  validation {
    condition     = length(var.admin_cidrs) > 0 && alltrue([for c in var.admin_cidrs : can(cidrhost(c, 0))])
    error_message = "admin_cidrs must be a non-empty list of valid CIDR blocks."
  }

  validation {
    condition     = !contains(var.admin_cidrs, "0.0.0.0/0") && !contains(var.admin_cidrs, "::/0")
    error_message = "admin_cidrs must not contain 0.0.0.0/0 or ::/0; use your own address."
  }
}

variable "k3s_version" {
  description = "K3s release to install (INSTALL_K3S_VERSION). Pinned so a rebuilt droplet matches the cluster the manifests were tested on."
  type        = string
  default     = "v1.32.2+k3s1"
}
