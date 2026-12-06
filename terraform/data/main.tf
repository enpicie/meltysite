# The site's data, apart from the site. Two buckets, split by who may read them (Noah,
# 2026-12-05: "having a bucket for all this static data is probably useful"; "any files that we
# depend on should at least be in s3 ... and not served so it's secure"):
#
#   <app>-static-data    served. One private S3 bucket behind its own CloudFront distribution,
#                        through the same module as terraform/frontend. One folder per tool:
#                          current-codle/   Current Codle's answer files and valid guesses
#                          sprite-viewer/   the sprite viewer's game data
#   <app>-private-data   never served. No distribution and no bucket policy: only an AWS login
#                        can read it. One folder per tool:
#                          current-codle/   the record (queue.json) and the move data
#
# No release uploads to either or deletes from either: the data is built and uploaded by hand,
# and the release only makes sure the buckets exist and gives the build the served addresses.
# Both keep old versions, so a file replaced or deleted by mistake can be brought back. The
# site's own bucket keeps none: every release rebuilds it from the repo.
#
# The served bucket is at its distribution's *.cloudfront.net address, with no custom domain:
# nobody types this address, and a domain would need a certificate and a DNS record added by
# hand. The site's pages are at another address, so the module adds CORS headers for
# allowed_origins. The module gzips text files at the edge (v1.3.1): nothing sits in front of
# this address to do it, as something does for the site's own.

locals {
  allowed_origins = [for origin in split(",", var.allowed_origins) : trimspace(origin) if trimspace(origin) != ""]
  static_name     = "${var.app_name}-static-data"
  private_name    = "${var.app_name}-private-data"
  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}

####################################################
# Static data: served
####################################################
module "static_data" {
  source = "git::https://github.com/enpicie/tf-module-s3-cloudfront-website.git?ref=v1.3.1"

  website_name         = local.static_name
  cors_allowed_origins = local.allowed_origins
  common_tags          = local.tags
}

resource "aws_s3_bucket_versioning" "static_data" {
  bucket = module.static_data.s3_bucket_id

  versioning_configuration {
    status = "Enabled"
  }
}

####################################################
# Private data: never served
####################################################
resource "aws_s3_bucket" "private_data" {
  bucket = local.private_name
  tags   = merge(local.tags, { Name = local.private_name })
}

resource "aws_s3_bucket_public_access_block" "private_data" {
  bucket = aws_s3_bucket.private_data.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "private_data" {
  bucket = aws_s3_bucket.private_data.id

  versioning_configuration {
    status = "Enabled"
  }
}
