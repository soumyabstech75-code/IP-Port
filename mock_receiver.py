"""Local Mock TCP / UDP Receiver for testing IoT Device Packet Sender.

Run this utility script in a terminal to receive and display live packets
transmitted from the web application dashboard:

Usage:
    python mock_receiver.py --proto TCP --port 8080
    python mock_receiver.py --proto UDP --port 8080
"""

import argparse
import socket
import sys
from datetime import datetime

def run_tcp_receiver(host: str, port: int):
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        server.bind((host, port))
        server.listen(5)
        print(f"==================================================")
        print(f" [MOCK TCP SERVER] Listening on {host}:{port}")
        print(f" Press Ctrl+C to stop.")
        print(f"==================================================")

        count = 0
        while True:
            conn, addr = server.accept()
            count += 1
            now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            data = conn.recv(65535)
            if data:
                text = data.decode("utf-8", errors="replace")
                print(f"\n[#{count}] {now} - Received {len(data)} bytes from {addr[0]}:{addr[1]} via TCP")
                print(f"Payload: {text}")
            conn.close()
    except KeyboardInterrupt:
        print("\n[MOCK TCP SERVER] Stopped by user.")
    except Exception as e:
        print(f"\n[MOCK TCP SERVER] Error: {e}", file=sys.stderr)
    finally:
        server.close()

def run_udp_receiver(host: str, port: int):
    server = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        server.bind((host, port))
        print(f"==================================================")
        print(f" [MOCK UDP SERVER] Listening on {host}:{port}")
        print(f" Press Ctrl+C to stop.")
        print(f"==================================================")

        count = 0
        while True:
            data, addr = server.recvfrom(65535)
            count += 1
            now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            text = data.decode("utf-8", errors="replace")
            print(f"\n[#{count}] {now} - Received {len(data)} bytes from {addr[0]}:{addr[1]} via UDP")
            print(f"Payload: {text}")
    except KeyboardInterrupt:
        print("\n[MOCK UDP SERVER] Stopped by user.")
    except Exception as e:
        print(f"\n[MOCK UDP SERVER] Error: {e}", file=sys.stderr)
    finally:
        server.close()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Mock Socket Receiver for IoT Telemetry Testing")
    parser.add_argument("--proto", choices=["TCP", "UDP", "tcp", "udp"], default="TCP", help="Transport protocol (TCP or UDP)")
    parser.add_argument("--host", default="0.0.0.0", help="Host interface to bind (default 0.0.0.0)")
    parser.add_argument("--port", type=int, default=8080, help="Port to listen on (default 8080)")
    args = parser.parse_args()

    protocol = args.proto.upper()
    if protocol == "TCP":
        run_tcp_receiver(args.host, args.port)
    else:
        run_udp_receiver(args.host, args.port)
