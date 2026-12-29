terraform {
  required_version = ">= 1.11.0"

  backend "s3" {
    bucket       = "imdevinc-tf-storage"
    region       = "us-west-1"
    key          = "buzzer-room"
    use_lockfile = true
  }

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.30.0"
    }
  }
}

variable "cloudflare_account_id" {
  type        = string
  default     = null
  description = "Select an account explicitly if the API token can access more than one."
}

data "cloudflare_accounts" "available" {
  count     = var.cloudflare_account_id == null ? 1 : 0
  max_items = 2

  lifecycle {
    postcondition {
      condition     = length(self.result) == 1
      error_message = "The API token must have access to exactly one Cloudflare account. Scope the token to one account or set cloudflare_account_id."
    }
  }
}

locals {
  account_id = var.cloudflare_account_id != null ? var.cloudflare_account_id : one(data.cloudflare_accounts.available[0].result[*].id)
  config     = jsondecode(file("${path.module}/../wrangler.json"))
}

resource "cloudflare_worker" "buzzer_room" {
  account_id = local.account_id
  name       = local.config.name
  subdomain = {
    enabled          = true
    previews_enabled = local.config.preview_urls
  }
}
