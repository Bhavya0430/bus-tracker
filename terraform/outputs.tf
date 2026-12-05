output "public_ip" {
  description = "Public IP of the app server. Use as the EC2_HOST secret."
  value       = aws_instance.app.public_ip
}

output "app_url" {
  value = "http://${aws_instance.app.public_ip}"
}
