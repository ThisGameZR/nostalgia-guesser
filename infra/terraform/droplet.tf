resource "digitalocean_vpc" "main" {
  name     = "nostalgiaguesser"
  region   = var.region
  ip_range = "10.10.10.0/24"
}

resource "digitalocean_droplet" "k3s" {
  name      = "nostalgiaguesser-k3s"
  region    = var.region
  size      = var.droplet_size
  image     = "ubuntu-24-04-x64"
  vpc_uuid  = digitalocean_vpc.main.id
  ssh_keys  = var.ssh_key_fingerprints
  user_data = templatefile("${path.module}/cloud-init.yaml", { k3s_version = var.k3s_version })

  # K3s itself does most of the resource-holding; letting DO monitor
  # the box for CPU/memory pressure is free and worth having on day one
  # per the doc's "observability from day one" NFR (cluster-level,
  # complementing the app-level Prometheus/Grafana in k8s/observability/).
  monitoring = true
  backups    = false
}

resource "digitalocean_firewall" "k3s" {
  name        = "nostalgiaguesser-k3s"
  droplet_ids = [digitalocean_droplet.k3s.id]

  # SSH and the K3s API are reachable only from var.admin_cidrs.
  inbound_rule {
    protocol         = "tcp"
    port_range       = "22"
    source_addresses = var.admin_cidrs
  }
  inbound_rule {
    protocol         = "tcp"
    port_range       = "6443"
    source_addresses = var.admin_cidrs
  }

  # HTTP/HTTPS must stay public: port 80 is also needed for the Let's Encrypt
  # HTTP-01 challenge.
  inbound_rule {
    protocol         = "tcp"
    port_range       = "80"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }
  inbound_rule {
    protocol         = "tcp"
    port_range       = "443"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }

  outbound_rule {
    protocol              = "tcp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
  outbound_rule {
    protocol              = "udp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
}
