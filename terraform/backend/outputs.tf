output "api_url" {
  description = "The frame data endpoint. The release builds the site with VITE_API_URL set to this."
  value       = "${aws_apigatewayv2_stage.env_stage.invoke_url}/frame-data"
}

output "current_codle_stats_url" {
  description = "Current Codle's stats endpoint. The release builds the site with VITE_CURRENT_CODLE_STATS_URL set to this."
  value       = "${aws_apigatewayv2_stage.env_stage.invoke_url}/current-codle-stats"
}

output "current_codle_stats_table" {
  description = "Current Codle's stats table"
  value       = aws_dynamodb_table.current_codle_stats.name
}

output "function_name" {
  description = "Lambda function name"
  value       = aws_lambda_function.frame_data_api.function_name
}

output "log_group_name" {
  description = "CloudWatch log group name"
  value       = aws_cloudwatch_log_group.lambda.name
}
