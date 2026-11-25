provider "aws" {
  # CloudFront only reads certificates from us-east-1, so this is required
  # https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cnames-and-https-requirements.html
  alias  = "us_east_1"
  region = "us-east-1"
}

resource "aws_acm_certificate" "cert" {
  provider          = aws.us_east_1
  domain_name       = var.domain_name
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
  provider        = aws.us_east_1
  certificate_arn = aws_acm_certificate.cert.arn
  # The DNS validation record is added by hand at the domain's DNS provider (one-time setup,
  # as for find-my-fgc). The first apply waits here until the certificate is issued.
}
