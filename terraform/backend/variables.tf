variable "app_name" {
  description = "Name of the backend, <APP_NAME>-backend (the Lambda is <app_name>-<env>; its zip artifacts live under this prefix in the artifact bucket)"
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

variable "bucket_name" {
  description = "S3 bucket holding the Lambda zip uploaded by the deploy workflow"
  type        = string
}

variable "node_runtime" {
  description = "Node.js major version for the Lambda runtime (e.g., 22 -> nodejs22.x)"
  type        = string
  default     = "22"
}

variable "architecture" {
  description = "Lambda architecture (x86_64 or arm64). The bundle is plain JS, so either works."
  type        = string
  default     = "arm64"
}

variable "table_name" {
  description = "DynamoDB table the API reads frame data from (read-only: Scan only)"
  type        = string
  default     = "MBAACC-Frame-Data"
}

variable "table_region" {
  description = "Region of the DynamoDB table"
  type        = string
  default     = "us-east-2"
}

variable "allowed_origins" {
  description = "Comma-separated browser origins allowed to read the API (CORS), e.g. \"https://melty.example\". \"*\" allows any; the data is public."
  type        = string
  default     = "*"
}

variable "cache_max_age_seconds" {
  description = "Cache-Control max-age on successful responses (browsers and any CDN in front)"
  type        = number
  default     = 300
}

variable "memory_cache_seconds" {
  description = "How long a warm Lambda instance reuses its last table read"
  type        = number
  default     = 60
}

variable "throttle_rate_limit" {
  description = "Steady-state requests per second the API Gateway stage accepts before answering 429. This is what bounds the cost of anonymous traffic."
  type        = number
  default     = 10
}

variable "throttle_burst_limit" {
  description = "Burst requests the API Gateway stage accepts above the steady rate"
  type        = number
  default     = 20
}

variable "stats_throttle_rate_limit" {
  description = "Steady-state requests per second the Current Codle stats routes accept before answering 429, apart from the frame data route's limit. A player sends once when they finish and reads once per later load."
  type        = number
  default     = 5
}

variable "stats_throttle_burst_limit" {
  description = "Burst requests the Current Codle stats routes accept above their steady rate"
  type        = number
  default     = 10
}

variable "reserved_concurrency" {
  description = "Reserved concurrent executions for the Lambda; -1 leaves it unreserved. Off by default because the stage throttle already bounds traffic, and reserving fails on accounts whose unreserved pool would drop below AWS's minimum."
  type        = number
  default     = -1
}

variable "log_retention_days" {
  description = "CloudWatch log retention for the Lambda"
  type        = number
  default     = 30
}
