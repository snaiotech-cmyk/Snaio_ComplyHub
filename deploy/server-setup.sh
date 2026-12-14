#!/bin/bash
# One-time setup of a fresh Hostinger KVM VPS (Ubuntu 24.04) for ComplyHub.
# Run as root:  bash server-setup.sh <deploy-user> "<your SSH public key>"
# It creates a sudo user with your SSH key, turns off password and root login over SSH,
# opens only ports 22, 80 and 443, enables automatic security updates, adds swap and installs Docker.
set -euo pipefail
USER_NAME="${1:?Usage: server-setup.sh <deploy-user> \"<ssh public key>\"}"
PUBKEY="${2:?Give your SSH public key (the text of ~/.ssh/id_ed25519.pub) in quotes}"

echo "== Updating packages"
apt-get update -y && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y
DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl git ufw fail2ban unattended-upgrades

echo "== Creating user ${USER_NAME}"
if ! id "$USER_NAME" >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" "$USER_NAME"
fi
usermod -aG sudo "$USER_NAME"
install -d -m 700 -o "$USER_NAME" -g "$USER_NAME" "/home/$USER_NAME/.ssh"
grep -qxF "$PUBKEY" "/home/$USER_NAME/.ssh/authorized_keys" 2>/dev/null || echo "$PUBKEY" >> "/home/$USER_NAME/.ssh/authorized_keys"
chown "$USER_NAME:$USER_NAME" "/home/$USER_NAME/.ssh/authorized_keys" && chmod 600 "/home/$USER_NAME/.ssh/authorized_keys"
echo "$USER_NAME ALL=(ALL) NOPASSWD:ALL" > "/etc/sudoers.d/90-$USER_NAME" && chmod 440 "/etc/sudoers.d/90-$USER_NAME"

echo "== Hardening SSH (key login only, no root login)"
cat > /etc/ssh/sshd_config.d/90-complyhub.conf <<EOF
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
EOF
systemctl reload ssh || systemctl reload sshd

echo "== Firewall: allow 22, 80, 443 only"
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

echo "== Automatic security updates and fail2ban"
dpkg-reconfigure -f noninteractive unattended-upgrades
systemctl enable --now fail2ban

echo "== 2 GB swap (helps the build on 8 GB RAM)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi

echo "== Time zone Asia/Kolkata"
timedatectl set-timezone Asia/Kolkata

echo "== Installing Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi
usermod -aG docker "$USER_NAME"
# Docker publishes ports around ufw; only Caddy publishes 80/443, and Postgres publishes nothing.

echo
echo "Done. Test in a NEW terminal before closing this one:  ssh ${USER_NAME}@<server-ip>"
