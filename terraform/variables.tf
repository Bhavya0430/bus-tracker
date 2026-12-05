variable "region" {
  description = "AWS region to deploy into"
  type        = string
  default     = "us-east-1"
}

variable "project" {
  description = "Name prefix for resources"
  type        = string
  default     = "bus-tracker"
}

variable "instance_type" {
  description = "EC2 instance type (pick a free-tier eligible type for your account)"
  type        = string
  default     = "t3.micro"
}

variable "public_key_path" {
  description = "Path to the SSH public key used for deployment"
  type        = string
  default     = "~/.ssh/id_ed25519.pub"
}

variable "ssh_cidr" {
  description = "CIDR allowed to SSH in. GitHub Actions needs access too, so 0.0.0.0/0 is the simple (less secure) choice for a mini project."
  type        = string
  default     = "0.0.0.0/0"
}
