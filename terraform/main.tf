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
  account_id  = var.cloudflare_account_id != null ? var.cloudflare_account_id : one(data.cloudflare_accounts.available[0].result[*].id)
  config      = jsondecode(file("${path.module}/../wrangler.json"))
  worker_file = "${path.module}/../${local.config.main}"
}

resource "cloudflare_workers_script" "buzzer_room" {
  account_id         = local.account_id
  script_name        = local.config.name
  compatibility_date = local.config.compatibility_date
  main_module        = basename(local.worker_file)
  content_file       = local.worker_file
  content_sha256     = filesha256(local.worker_file)

  assets = {
    directory = "${path.module}/../${local.config.assets.directory}"
    config = {
      run_worker_first = local.config.assets.run_worker_first
    }
  }

  bindings = [
    for binding in local.config.durable_objects.bindings : {
      name       = binding.name
      type       = "durable_object_namespace"
      class_name = binding.class_name
    }
  ]

  migrations = {
    new_tag            = local.config.migrations[0].tag
    new_sqlite_classes = local.config.migrations[0].new_sqlite_classes
  }
}

resource "cloudflare_workers_script_subdomain" "buzzer_room" {
  account_id       = cloudflare_workers_script.buzzer_room.account_id
  script_name      = cloudflare_workers_script.buzzer_room.script_name
  enabled          = true
  previews_enabled = false
}
