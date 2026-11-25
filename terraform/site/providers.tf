terraform {
  # "~> 5.0" is find-my-fgc's constraint for this module (v1.2.0), kept with it.
  # terraform/frame-data-api pins 6.x; separate roots and states, so the two don't clash.
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
  # Configured at init by enpicie/gh-action-workflow-terraform-run
  # (bucket <account-id>-terraform-state, key from the workflow's state_key).
  backend "s3" {}
}

provider "aws" {
  region = var.aws_region
}
