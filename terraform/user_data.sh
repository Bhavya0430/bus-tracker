#!/bin/bash
set -e
apt-get update -y
apt-get install -y docker.io docker-compose-v2
systemctl enable --now docker
usermod -aG docker ubuntu
mkdir -p /opt/bus-tracker
chown ubuntu:ubuntu /opt/bus-tracker
