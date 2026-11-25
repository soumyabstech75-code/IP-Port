"""Socket transmission module for TCP and UDP communication.

Handles socket creation, connection timeouts, transmission, error handling,
and latency measurement for IPv4 and IPv6 destinations.
"""

import socket
import time
import ipaddress
from typing import Dict, Any, Tuple

class SocketTransmissionError(Exception):
    """Exception for socket communication issues with detailed user-friendly messages."""
    def __init__(self, message: str, status_code: str = "Transmission Error", details: str = ""):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.details = details

def get_address_family(host_or_ip: str, port: int = 80) -> Tuple[socket.AddressFamily, str]:
    """Detects whether an IP or DNS hostname is IPv4 or IPv6, resolving DNS if needed."""
    cleaned = host_or_ip.strip()
    try:
        ip = ipaddress.ip_address(cleaned)
        family = socket.AF_INET6 if ip.version == 6 else socket.AF_INET
        return family, cleaned
    except ValueError:
        # DNS hostname (e.g. localhost, broker.hivemq.com)
        try:
            infos = socket.getaddrinfo(cleaned, port, socket.AF_UNSPEC)
            if infos:
                family = infos[0][0]
                resolved_ip = str(infos[0][4][0])
                return family, resolved_ip
        except Exception:
            pass
        return socket.AF_INET, cleaned

def send_tcp_packet(
    ip: str,
    port: int,
    packet_bytes: bytes,
    timeout: float = 5.0
) -> Dict[str, Any]:
    """Transmits packet data over a TCP socket connection.

    Steps:
    1. Resolve address family and DNS if hostname provided.
    2. Establish connection with configurable timeout.
    3. Transmit packet data using sendall().
    4. Ensure socket is closed in finally block.
    """
    sock = None
    t_start = time.perf_counter()
    connect_time_ms = 0.0

    try:
        # Connection step (supports IPv4, IPv6, and DNS hostnames seamlessly)
        connect_start = time.perf_counter()
        sock = socket.create_connection((ip, port), timeout=timeout)
        connect_time_ms = round((time.perf_counter() - connect_start) * 1000, 2)

        # Transmission step
        sock.sendall(packet_bytes)
        total_time_ms = round((time.perf_counter() - t_start) * 1000, 2)
        peer_name = sock.getpeername()
        resolved_ip = peer_name[0] if peer_name else ip

        return {
            "success": True,
            "status": "Sent Successfully",
            "protocol": "TCP",
            "destination_ip": ip,
            "resolved_ip": resolved_ip if resolved_ip != ip else None,
            "destination_port": port,
            "bytes_transmitted": len(packet_bytes),
            "connection_time_ms": connect_time_ms,
            "total_time_ms": total_time_ms,
            "delivery_guarantee": "Transport-level confirmed (TCP sendall completed). Application-level ACK requires receiver-specific response protocol.",
            "message": f"Successfully connected to {ip}{f' ({resolved_ip})' if resolved_ip != ip else ''}:{port} and transmitted {len(packet_bytes)} bytes over TCP."
        }

    except socket.timeout:
        is_gov_portal = "rajasthan.gov.in" in ip.lower() or "nic.in" in ip.lower() or "gov.in" in ip.lower()
        gov_hint = (
            f"\n• Government/State VLTS Portal ({ip}): State data center firewalls strictly drop incoming TCP connections from public residential/broadband IPs unless the IP is whitelisted on the vendor portal or transmitting from an approved M2M Telecom APN.\n"
            f"• Switch to UDP to transmit without a TCP handshake requirement, or test locally on 127.0.0.1:8080."
            if is_gov_portal else ""
        )
        raise SocketTransmissionError(
            message=f"TCP connection timed out after {timeout:.1f}s while trying to reach {ip}:{port}.",
            status_code="Timeout",
            details=(
                f"Destination {ip}:{port} did not respond to the TCP handshake within {timeout:.1f}s.\n"
                "• Many IoT telemetry gateways listen on UDP instead of TCP (switch to UDP to transmit without handshake).\n"
                f"• If targeting an external device, verify that port {port} is open in its firewall.\n"
                "• For immediate local testing, use 127.0.0.1:8080 where the built-in receiver is active."
                f"{gov_hint}"
            )
        )
    except ConnectionRefusedError:
        is_local = ip in ("127.0.0.1", "localhost", "::1", "0.0.0.0")
        local_hint = (
            f"\n• Target is local loopback ({ip}). No service is currently listening on port {port}.\n"
            f"• Click 'Start Receiver on Port {port}' in the dashboard to start an immediate local listener on this port!"
            if is_local else
            f"\n• Destination {ip} rejected the connection on port {port}. Ensure the listener process is running and firewall allows port {port}."
        )
        raise SocketTransmissionError(
            message=f"TCP connection refused by destination {ip}:{port}.",
            status_code="Connection Failed",
            details=f"No service is actively listening on port {port} or the connection was actively rejected by the target host.{local_hint}"
        )
    except socket.gaierror as e:
        raise SocketTransmissionError(
            message=f"Address resolution error for {ip}: {str(e)}",
            status_code="Connection Failed",
            details="The specified host address could not be resolved."
        )
    except OSError as e:
        raise SocketTransmissionError(
            message=f"Network OS error communicating with {ip}:{port}: {str(e)}",
            status_code="Transmission Error",
            details=f"Socket error code {e.errno if hasattr(e, 'errno') else 'N/A'}: {str(e)}"
        )
    finally:
        if sock is not None:
            try:
                sock.close()
            except Exception:
                pass

def send_udp_packet(
    ip: str,
    port: int,
    packet_bytes: bytes,
    timeout: float = 5.0
) -> Dict[str, Any]:
    """Transmits packet data over a UDP datagram socket.

    Steps:
    1. Resolve address family and DNS if hostname provided.
    2. Create socket (AF_INET/AF_INET6, SOCK_DGRAM).
    3. Send datagram using sendto().
    4. Ensure socket is closed in finally block.
    """
    family, resolved_ip = get_address_family(ip, port)
    sock = None
    t_start = time.perf_counter()

    try:
        sock = socket.socket(family, socket.SOCK_DGRAM)
        sock.settimeout(timeout)

        # UDP transmission
        bytes_sent = sock.sendto(packet_bytes, (resolved_ip, port))
        total_time_ms = round((time.perf_counter() - t_start) * 1000, 2)

        return {
            "success": True,
            "status": "Sent Successfully",
            "protocol": "UDP",
            "destination_ip": ip,
            "resolved_ip": resolved_ip if resolved_ip != ip else None,
            "destination_port": port,
            "bytes_transmitted": bytes_sent,
            "connection_time_ms": 0.0,
            "total_time_ms": total_time_ms,
            "delivery_guarantee": "Datagram accepted by local network stack. (UDP is connectionless; delivery is not guaranteed without receiver ACK).",
            "message": f"Successfully handed {bytes_sent} bytes to local network stack for UDP transmission to {ip}{f' ({resolved_ip})' if resolved_ip != ip else ''}:{port}."
        }

    except socket.timeout:
        raise SocketTransmissionError(
            message=f"UDP socket operation timed out after {timeout:.1f}s for {ip}:{port}.",
            status_code="Timeout",
            details="Socket operation timed out."
        )
    except socket.gaierror as e:
        raise SocketTransmissionError(
            message=f"DNS resolution error for '{ip}': {str(e)}",
            status_code="Connection Failed",
            details=f"Could not resolve DNS hostname '{ip}'. Verify domain spelling and DNS connectivity."
        )
    except OSError as e:
        raise SocketTransmissionError(
            message=f"Network OS error transmitting UDP datagram to {ip}:{port}: {str(e)}",
            status_code="Transmission Error",
            details=f"Socket error: {str(e)}"
        )
    finally:
        if sock is not None:
            try:
                sock.close()
            except Exception:
                pass

def test_socket_reachability(
    ip: str,
    port: int,
    protocol: str,
    timeout: float = 3.0
) -> Dict[str, Any]:
    """Tests basic connectivity or reachability to the destination.

    For TCP: Performs a 3-way handshake connect and disconnects.
    For UDP: Tests socket creation, address binding and resolution.
    """
    protocol_upper = protocol.strip().upper()
    t_start = time.perf_counter()

    if protocol_upper == "TCP":
        sock = None
        try:
            sock = socket.create_connection((ip, port), timeout=timeout)
            latency_ms = round((time.perf_counter() - t_start) * 1000, 2)
            peer = sock.getpeername()
            resolved = peer[0] if peer else ip
            return {
                "success": True,
                "status": "Connected",
                "protocol": "TCP",
                "destination_ip": ip,
                "resolved_ip": resolved if resolved != ip else None,
                "destination_port": port,
                "latency_ms": latency_ms,
                "message": f"TCP connection handshake succeeded in {latency_ms}ms to {ip}{f' ({resolved})' if resolved != ip else ''}. Destination is reachable and accepting connections."
            }
        except socket.timeout:
            return {
                "success": False,
                "status": "Timeout",
                "protocol": "TCP",
                "destination_ip": ip,
                "destination_port": port,
                "latency_ms": round((time.perf_counter() - t_start) * 1000, 2),
                "message": f"TCP connection test timed out after {timeout:.1f}s. Destination host did not respond."
            }
        except ConnectionRefusedError:
            return {
                "success": False,
                "status": "Connection Failed",
                "protocol": "TCP",
                "destination_ip": ip,
                "destination_port": port,
                "latency_ms": round((time.perf_counter() - t_start) * 1000, 2),
                "message": f"TCP connection was refused by {ip}:{port}. Port is not open or actively rejecting connections."
            }
        except socket.gaierror as e:
            return {
                "success": False,
                "status": "Connection Failed",
                "protocol": "TCP",
                "destination_ip": ip,
                "destination_port": port,
                "latency_ms": round((time.perf_counter() - t_start) * 1000, 2),
                "message": f"DNS resolution failed for '{ip}': {str(e)}"
            }
        except Exception as e:
            return {
                "success": False,
                "status": "Connection Failed",
                "protocol": "TCP",
                "destination_ip": ip,
                "destination_port": port,
                "latency_ms": round((time.perf_counter() - t_start) * 1000, 2),
                "message": f"Connection test failed: {str(e)}"
            }
        finally:
            if sock:
                try:
                    sock.close()
                except Exception:
                    pass

    elif protocol_upper == "UDP":
        family, resolved_ip = get_address_family(ip, port)
        sock = None
        try:
            sock = socket.socket(family, socket.SOCK_DGRAM)
            sock.settimeout(timeout)
            sock.connect((resolved_ip, port))
            latency_ms = round((time.perf_counter() - t_start) * 1000, 2)
            return {
                "success": True,
                "status": "Ready",
                "protocol": "UDP",
                "destination_ip": ip,
                "resolved_ip": resolved_ip if resolved_ip != ip else None,
                "destination_port": port,
                "latency_ms": latency_ms,
                "message": f"UDP socket setup and route verification to {ip}{f' ({resolved_ip})' if resolved_ip != ip else ''}:{port} succeeded. (Note: UDP is connectionless; packets can be transmitted)."
            }
        except socket.gaierror as e:
            return {
                "success": False,
                "status": "Connection Failed",
                "protocol": "UDP",
                "destination_ip": ip,
                "destination_port": port,
                "latency_ms": round((time.perf_counter() - t_start) * 1000, 2),
                "message": f"DNS resolution failed for '{ip}': {str(e)}"
            }
        except Exception as e:
            return {
                "success": False,
                "status": "Connection Failed",
                "protocol": "UDP",
                "destination_ip": ip,
                "destination_port": port,
                "latency_ms": round((time.perf_counter() - t_start) * 1000, 2),
                "message": f"UDP socket route test failed: {str(e)}"
            }
        finally:
            if sock:
                try:
                    sock.close()
                except Exception:
                    pass

    else:
        return {
            "success": False,
            "status": "Transmission Error",
            "protocol": protocol,
            "destination_ip": ip,
            "destination_port": port,
            "latency_ms": 0.0,
            "message": f"Unsupported protocol '{protocol}'. Must be TCP or UDP."
        }
