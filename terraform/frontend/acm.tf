provider "aws" {
  # CloudFront only reads certificates from us-east-1, so this is required
  # https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cnames-and-https-requirements.html
  alias  = "us_east_1"
  region = "us-east-1"
}

# Only with a custom domain (local.domain_name in main.tf). Without one, neither resource
# exists: no certificate is requested and nothing waits on DNS.
resource "aws_acm_certificate" "cert" {
  count = local.domain_name == null ? 0 : 1

  provider          = aws.us_east_1
  domain_name       = local.domain_name
  validation_method = "DNS"

  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_acm_certificate_validation" "cert" {
  count = local.domain_name == null ? 0 : 1

  provider        = aws.us_east_1
  certificate_arn = aws_acm_certificate.cert[0].arn
  # The DNS validation record is added by hand at the domain's DNS provider (one-time setup,
  # as for find-my-fgc). The first apply with a domain waits here until the certificate is issued.
}
