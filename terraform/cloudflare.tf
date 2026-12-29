data "cloudflare_zone" "imdevinc" {
  filter = {
    account = { id = local.account_id }
    name    = "imdevinc.com"
    status  = "active"
  }
}

resource "cloudflare_workers_custom_domain" "buzzer_room" {
  account_id       = cloudflare_workers_script.buzzer_room.account_id
  hostname         = "buzzer.${data.cloudflare_zone.imdevinc.name}"
  service          = cloudflare_workers_script.buzzer_room.script_name
  zone_id          = data.cloudflare_zone.imdevinc.id
  zone_name        = data.cloudflare_zone.imdevinc.name
  enabled          = true
  previews_enabled = false
}
