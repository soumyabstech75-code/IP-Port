"""Configuration module for IoT Device Packet Sender backend.

Manages application settings, socket timeouts, packet size constraints,
and destination IP allowlist policies for security.
"""

import os
import ipaddress
import socket
from typing import List, Tuple

# Server settings
# Bind to 127.0.0.1 by default for local-only safety and a directly clickable browser URL (override with HOST=0.0.0.0 for LAN/QR access)
HOST = os.getenv("HOST", "127.0.0.1")
PORT = int(os.getenv("PORT", "8000"))

# Socket communication limits
DEFAULT_SOCKET_TIMEOUT = float(os.getenv("DEFAULT_SOCKET_TIMEOUT", "4.0"))
MAX_SOCKET_TIMEOUT = float(os.getenv("MAX_SOCKET_TIMEOUT", "30.0"))
MAX_PACKET_SIZE_BYTES = int(os.getenv("MAX_PACKET_SIZE_BYTES", "65535"))  # Max UDP payload size

# Timestamp configuration
TIMESTAMP_FORMAT = "%Y-%m-%d %H:%M:%S"

# Security: IP Destination Allowlist
# Enabled by default for all user-specified destinations so external IoT devices/gateways (e.g. 183.82.100.200) can be reached.
IP_ALLOWLIST_ENABLED = os.getenv("IP_ALLOWLIST_ENABLED", "false").lower() in ("true", "1", "yes")
ALLOW_ALL_DESTINATIONS = os.getenv("ALLOW_ALL_DESTINATIONS", "true").lower() in ("true", "1", "yes")

# Default allowed destination CIDRs
DEFAULT_ALLOWED_CIDRS = [
    "127.0.0.0/8",      # IPv4 loopback
    "::1/128",          # IPv6 loopback
    "10.0.0.0/8",       # RFC1918 Class A private
    "172.16.0.0/12",    # RFC1918 Class B private
    "192.168.0.0/16",   # RFC1918 Class C private
    "169.254.0.0/16",   # IPv4 Link-local
    "fc00::/7",         # IPv6 Unique Local
    "fe80::/10",        # IPv6 Link-local
    "183.82.100.200/32",# Specific authorized external IoT gateway
    "183.82.0.0/16",    # External network subnet
]

# Parse allowed networks
def get_allowed_networks() -> List[ipaddress._BaseNetwork]:
    custom_cidrs = os.getenv("ALLOWED_DESTINATIONS", "").strip()
    cidr_list = list(DEFAULT_ALLOWED_CIDRS)
    if custom_cidrs:
        for item in custom_cidrs.split(","):
            cleaned = item.strip()
            if cleaned and cleaned not in cidr_list:
                cidr_list.append(cleaned)

    networks: List[ipaddress._BaseNetwork] = []
    for cidr in cidr_list:
        try:
            networks.append(ipaddress.ip_network(cidr, strict=False))
        except ValueError:
            pass
    return networks

ALLOWED_NETWORKS = get_allowed_networks()

def is_destination_allowed(host_or_ip: str) -> Tuple[bool, str]:
    """Validates if a destination IP or resolved DNS hostname is permissible under security policy."""
    cleaned = host_or_ip.strip()

    if ALLOW_ALL_DESTINATIONS or not IP_ALLOWLIST_ENABLED:
        return True, "Destination allowed (Allowlist disabled or unrestricted mode enabled)"

    # Try resolving to IP if it's a DNS hostname
    try:
        ip_obj = ipaddress.ip_address(cleaned)
    except ValueError:
        # Resolve DNS hostname
        try:
            resolved_ip_str = socket.gethostbyname(cleaned)
            ip_obj = ipaddress.ip_address(resolved_ip_str)
        except Exception as e:
            return False, f"DNS Resolution Failed: Hostname '{cleaned}' could not be resolved ({e})"

    for network in ALLOWED_NETWORKS:
        if ip_obj in network:
            return True, f"Destination {host_or_ip} ({ip_obj}) matches allowed subnet {network}"

    return False, (
        f"Security Policy: Destination {host_or_ip} ({ip_obj}) is not in the authorized allowlist. "
        f"Allowed networks include loopback (127.0.0.1) and private subnets (10.x, 172.16-31.x, 192.168.x). "
        f"Configure ALLOWED_DESTINATIONS or ALLOW_ALL_DESTINATIONS=true in backend environment to permit external addresses."
    )
