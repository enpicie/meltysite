# The site: one private S3 bucket behind one CloudFront distribution, through the same
# module and version as find-my-fgc's terraform/frontend. The release uploads the whole
# built site (the frontend-dist artifact, the root dist/) to the bucket root, and stores each
# page folder's index.html under the folder's own key as well (learn/, events/, frame-data/,
# sprite-viewer/): the module's default_root_object covers / only, and CloudFront asks S3 for
# the key learn/ when /learn/ is requested. See .github/workflows/workflow-deploy.yml.

locals {
  # The custom domain is optional. The workflow passes TF_VAR_domain_name empty when there is
  # none, and the module wants null for "no domain": then it sets no alias and serves the site
  # with CloudFront's own certificate at the distribution's *.cloudfront.net address.
  domain_name = var.domain_name == "" ? null : var.domain_name
}

module "website" {
  source = "git::https://github.com/enpicie/tf-module-s3-cloudfront-website.git?ref=v1.2.0"

  website_name        = var.app_name
  domain_name         = local.domain_name
  acm_certificate_arn = local.domain_name == null ? null : aws_acm_certificate_validation.cert[0].certificate_arn

  common_tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}
