output "current_codle_data_url" {
  description = "Current Codle's data folder. The release builds the site with VITE_CODLE_DATA_URL set to this."
  value       = "https://${module.static_data.cloudfront_domain_name}/current-codle"
}

output "sprite_viewer_data_url" {
  description = "The sprite viewer's data folder. The release builds the site with VITE_DATA_URL set to this."
  value       = "https://${module.static_data.cloudfront_domain_name}/sprite-viewer"
}

output "situation_tool_data_url" {
  description = "The situation tool's data folder. The release builds the site with VITE_SITUATION_TOOL_DATA_URL set to this."
  value       = "https://${module.static_data.cloudfront_domain_name}/situation-tool"
}

output "static_bucket_name" {
  description = "The served bucket. Current Codle's upload goes to s3://<static_bucket_name>/current-codle (CODLE_UPLOAD_TO); the sprite viewer's data to s3://<static_bucket_name>/sprite-viewer; the situation tool's to s3://<static_bucket_name>/situation-tool."
  value       = module.static_data.bucket_name
}

output "distribution_id" {
  description = "The distribution in front of the served bucket (CODLE_DISTRIBUTION, so an upload clears its cache)"
  value       = split("/", module.static_data.cloudfront_distribution_arn)[1]
}

output "private_bucket_name" {
  description = "The bucket that is never served. Current Codle's record and move data go to s3://<private_bucket_name>/current-codle (CODLE_PRIVATE_TO)."
  value       = aws_s3_bucket.private_data.bucket
}
