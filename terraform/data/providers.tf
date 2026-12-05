terraform {
  # The same constraint as terraform/frontend: the same module, in its own root and state.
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
