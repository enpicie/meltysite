# The site: one private S3 bucket behind one CloudFront distribution, through the same
# module and version as find-my-fgc's frontend. Each page is a folder in the bucket:
#   /frame-data/            frame-data/web/dist      (workflow-deploy.yml)
#   /sprite-viewer/         sprite-viewer/dist       (workflow-deploy.yml)
#   /sprite-viewer/data/    the game data, uploaded once by hand (sprite-viewer/README.md);
#                           the deploy never deletes or overwrites it.
# The module's default_root_object covers / only, so S3 has no answer for /frame-data/ or
# /sprite-viewer/. The deploy also stores each page's index.html under the folder's own key
# (frame-data/, sprite-viewer/), which is what CloudFront asks S3 for at those URLs.
# The site root (/) has no page yet: the module's default_root_object is index.html, which
# doesn't exist, so / answers with an error until a home page is uploaded.
module "website" {
  source = "git::https://github.com/enpicie/tf-module-s3-cloudfront-website.git?ref=v1.2.0"

  website_name        = var.app_name
  domain_name         = var.domain_name
  acm_certificate_arn = aws_acm_certificate_validation.cert.certificate_arn

  common_tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}
