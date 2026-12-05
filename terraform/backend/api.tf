# Public HTTP API in front of the Lambda, same shape as adomi-san-bot's.
# CORS is answered by the handler (ALLOWED_ORIGINS), so no cors_configuration here:
# two places would mean two answers. OPTIONS is routed to the handler for that reason.
resource "aws_apigatewayv2_api" "api" {
  name          = "${local.function_name}-api"
  protocol_type = "HTTP"

  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}

resource "aws_apigatewayv2_integration" "lambda_integration" {
  api_id                 = aws_apigatewayv2_api.api.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.frame_data_api.invoke_arn
  integration_method     = "POST"
  payload_format_version = "2.0"
}

# GET serves the data, HEAD is for uptime checks, OPTIONS answers CORS preflights.
# Any other method or path gets API Gateway's own 404 without invoking the Lambda.
resource "aws_apigatewayv2_route" "frame_data" {
  for_each = toset(["GET", "HEAD", "OPTIONS"])

  api_id    = aws_apigatewayv2_api.api.id
  route_key = "${each.key} /frame-data"
  target    = "integrations/${aws_apigatewayv2_integration.lambda_integration.id}"
}

# Current Codle's stats across players (current-codle/README.md, Stats): same Lambda. POST adds
# a finished game, GET reads a puzzle's row, OPTIONS answers the preflight a cross-origin JSON
# POST causes. No HEAD: nothing checks this path's uptime.
locals {
  current_codle_stats_routes = toset(["GET", "POST", "OPTIONS"])
}

resource "aws_apigatewayv2_route" "current_codle_stats" {
  for_each = local.current_codle_stats_routes

  api_id    = aws_apigatewayv2_api.api.id
  route_key = "${each.key} /current-codle-stats"
  target    = "integrations/${aws_apigatewayv2_integration.lambda_integration.id}"
}

resource "aws_apigatewayv2_stage" "env_stage" {
  api_id      = aws_apigatewayv2_api.api.id
  name        = var.deployment_env
  auto_deploy = true

  # The endpoint is public and unauthenticated; this is the cost cap. Past these
  # limits API Gateway answers 429 without invoking the Lambda or reading the table.
  default_route_settings {
    throttling_rate_limit  = var.throttle_rate_limit
    throttling_burst_limit = var.throttle_burst_limit
  }

  # The stats routes' own limit, set route by route, which overrides the default above for these
  # routes only (AWS: "Throttle requests to your HTTP APIs", route-level throttling), so a flood of
  # stats requests is answered 429 without drawing on the frame data route's allowance.
  dynamic "route_settings" {
    for_each = local.current_codle_stats_routes
    content {
      route_key              = "${route_settings.value} /current-codle-stats"
      throttling_rate_limit  = var.stats_throttle_rate_limit
      throttling_burst_limit = var.stats_throttle_burst_limit
    }
  }

  # Route settings name routes by key, so the routes must exist first.
  depends_on = [aws_apigatewayv2_route.current_codle_stats]

  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}

resource "aws_lambda_permission" "apigw" {
  statement_id  = "AllowAPIGatewayInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.frame_data_api.function_name
  principal     = "apigateway.amazonaws.com"

  # fully-qualified source ARN: this stage, any of the routed methods, this path only
  source_arn = "${aws_apigatewayv2_api.api.execution_arn}/${var.deployment_env}/*/frame-data"
}

# The same grant for /current-codle-stats: this stage, any of its routed methods, this path only.
resource "aws_lambda_permission" "apigw_current_codle_stats" {
  statement_id  = "AllowAPIGatewayInvokeCurrentCodleStats"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.frame_data_api.function_name
  principal     = "apigateway.amazonaws.com"

  source_arn = "${aws_apigatewayv2_api.api.execution_arn}/${var.deployment_env}/*/current-codle-stats"
}
