variable "app_name" {
  description = "Name of the site: the S3 bucket's name and the prefix of the CloudFront resources"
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

variable "domain_name" {
  description = "Custom domain name for the site (e.g. melty.example.com): SITE_DOMAIN_NAME in .github/deployment.env"
  type        = string
}
