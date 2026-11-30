output "api_url" {
  description = "The frame data endpoint. The release builds the site with VITE_API_URL set to this."
  value       = "${aws_apigatewayv2_stage.env_stage.invoke_url}/frame-data"
}

output "events_url" {
  description = "The events endpoint. The release builds the site with VITE_EVENTS_URL set to this."
  value       = "${aws_apigatewayv2_stage.env_stage.invoke_url}/events"
}

output "function_name" {
  description = "Lambda function name"
  value       = aws_lambda_function.frame_data_api.function_name
}

output "log_group_name" {
  description = "CloudWatch log group name"
  value       = aws_cloudwatch_log_group.lambda.name
}
