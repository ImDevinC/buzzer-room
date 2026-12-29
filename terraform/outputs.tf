output "site_url" {
  description = "The public custom domain for Buzzer Room."
  value       = "https://${cloudflare_workers_custom_domain.buzzer_room.hostname}"
}

output "workers_dev_url" {
  description = "The public workers.dev URL for Buzzer Room."
  value       = cloudflare_worker.buzzer_room.subdomain.url
}
