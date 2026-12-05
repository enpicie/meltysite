variable "app_name" {
  description = "Name of the application (APP_NAME). The buckets are <app_name>-static-data and <app_name>-private-data."
  type        = string
}

variable "deployment_env" {
  description = "Deployment environment (e.g., dev, prod)"
  type        = string
}

variable "aws_region" {
  description = "AWS region to deploy resources into"
  type        = string
  default     = "us-east-2"
}

variable "allowed_origins" {
  description = "Comma-separated browser origins allowed to read the data (CORS), e.g. \"https://melty.example\". \"*\" allows any; the data is public. The same value the API takes (ALLOWED_ORIGINS in .github/deployment.env)."
  type        = string

  # With none, no CORS header is sent and no page at the site's address can read the data.
  validation {
    condition     = length([for origin in split(",", var.allowed_origins) : origin if trimspace(origin) != ""]) > 0
    error_message = "allowed_origins must name at least one origin, or \"*\": the site reads this bucket from another address."
  }
}
