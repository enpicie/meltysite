data "aws_caller_identity" "current" {}
data "aws_partition" "current" {}

# The LambdaExecutionRole-* prefix is required: the deploy roles in aws-tf-iam-roles
# (policy-lambda.tf) may only create, change and pass roles with that prefix.
resource "aws_iam_role" "lambda_exec_role" {
  name = "LambdaExecutionRole-${local.function_name}"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}

# Read-only: the only data action is Scan, on the two tables it reads (frame data, and
# Teatime's events table, which Teatime creates and writes). Logs only to its own group.
resource "aws_iam_role_policy" "lambda_policy" {
  name = "${local.function_name}-policy"
  role = aws_iam_role.lambda_exec_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ScanFrameDataTable"
        Effect   = "Allow"
        Action   = "dynamodb:Scan"
        Resource = "arn:${data.aws_partition.current.partition}:dynamodb:${var.table_region}:${data.aws_caller_identity.current.account_id}:table/${var.table_name}"
      },
      {
        Sid      = "ScanEventsTable"
        Effect   = "Allow"
        Action   = "dynamodb:Scan"
        Resource = "arn:${data.aws_partition.current.partition}:dynamodb:${var.table_region}:${data.aws_caller_identity.current.account_id}:table/${var.events_table_name}"
      },
      {
        Sid      = "WriteOwnLogs"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.lambda.arn}:*"
      }
    ]
  })
}
