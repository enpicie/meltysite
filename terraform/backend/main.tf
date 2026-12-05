data "aws_s3_bucket" "lambda_bucket" {
  bucket = var.bucket_name
}

# Uploaded by enpicie/gh-action-workflow-upload-lambda-zip in workflow-deploy-backend.yml:
# s3://<bucket>/<app_name>/<app_name>-latest.zip (app_name is meltysite-backend), containing
# index.mjs at the root (the esbuild bundle from `npm run build:api`, AWS SDK included).
data "aws_s3_object" "lambda_zip_latest" {
  bucket = var.bucket_name
  key    = "${var.app_name}/${var.app_name}-latest.zip"
}

locals {
  function_name = "${var.app_name}-${var.deployment_env}"
}

resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/${local.function_name}"
  retention_in_days = var.log_retention_days

  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}

# Current Codle's stats across players: one row per puzzle number (the key), 14 counters, nothing
# about any player. The Lambda adds to it (UpdateItem) and reads it (GetItem), nothing else.
resource "aws_dynamodb_table" "current_codle_stats" {
  name         = "${local.function_name}-current-codle-stats"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "puzzle"

  attribute {
    name = "puzzle"
    type = "N"
  }

  deletion_protection_enabled = true

  point_in_time_recovery {
    enabled = true
  }

  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}

resource "aws_lambda_function" "frame_data_api" {
  function_name = local.function_name
  description   = "Frame data for the meltysite frame data page (read-only), and Current Codle's stats counters"
  s3_bucket     = data.aws_s3_bucket.lambda_bucket.id
  s3_key        = data.aws_s3_object.lambda_zip_latest.key
  handler       = "index.handler"
  runtime       = "nodejs${var.node_runtime}.x"
  architectures = [var.architecture]
  memory_size   = 256
  timeout       = 15
  role          = aws_iam_role.lambda_exec_role.arn

  reserved_concurrent_executions = var.reserved_concurrency

  environment {
    variables = {
      TABLE_NAME           = var.table_name
      TABLE_REGION         = var.table_region
      ALLOWED_ORIGINS      = var.allowed_origins
      CACHE_MAX_AGE        = tostring(var.cache_max_age_seconds)
      MEMORY_CACHE_SECONDS = tostring(var.memory_cache_seconds)

      CURRENT_CODLE_STATS_TABLE = aws_dynamodb_table.current_codle_stats.name
    }
  }

  # Ensures Lambda updates only if the zip file changes
  source_code_hash = data.aws_s3_object.lambda_zip_latest.etag

  depends_on = [aws_cloudwatch_log_group.lambda]

  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}
