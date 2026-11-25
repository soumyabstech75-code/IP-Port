"""Comprehensive test suite for IoT Device Packet Sender.

Tests:
1. Dynamic packet generation & backend timestamping.
2. Template placeholder replacement ({IMEI}, {LATITUDE}, {LONGITUDE}, {TIMESTAMP}).
3. Security allowlist checks and request validation.
4. Live TCP mock server packet transmission & reception verification.
5. Live UDP mock server packet transmission & reception verification.
6. Connection test option for TCP & UDP.
7. Error handling for closed ports and timeouts.
8. FastAPI REST endpoints (/send-packet, /test-connection, /preview-packet, /info).
"""

import sys
import os
import socket
import threading
import time
import json
from pathlib import Path

# Add backend directory to sys.path
backend_dir = Path(__file__).resolve().parent / "backend"
sys.path.insert(0, str(backend_dir))

from packet_generator import generate_packet, get_backend_timestamp, inspect_placeholders, PacketGenerationError
from socket_sender import send_tcp_packet, send_udp_packet, test_socket_reachability, SocketTransmissionError
from config import is_destination_allowed

# Test mock server globals
tcp_received_packets = []
udp_received_packets = []

def run_mock_tcp_server(host: str, port: int, stop_event: threading.Event):
    """Mock TCP listener that records incoming packets."""
    server_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server_sock.bind((host, port))
    server_sock.listen(5)
    server_sock.settimeout(0.5)

    while not stop_event.is_set():
        try:
            conn, addr = server_sock.accept()
            conn.settimeout(1.0)
            data = conn.recv(4096)
            if data:
                tcp_received_packets.append(data.decode("utf-8", errors="replace"))
            conn.close()
        except socket.timeout:
            continue
        except Exception:
            break

    server_sock.close()

def run_mock_udp_server(host: str, port: int, stop_event: threading.Event):
    """Mock UDP listener that records incoming datagrams."""
    server_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    server_sock.bind((host, port))
    server_sock.settimeout(0.5)

    while not stop_event.is_set():
        try:
            data, addr = server_sock.recvfrom(4096)
            if data:
                udp_received_packets.append(data.decode("utf-8", errors="replace"))
        except socket.timeout:
            continue
        except Exception:
            break

    server_sock.close()

def test_packet_generation():
    print("=== Test 1: Dynamic Packet Generation & Authoritative Timestamp ===")
    template = "IMEI={IMEI},LAT={LATITUDE},LONG={LONGITUDE},TIME={TIMESTAMP}"
    imei = "987654321012345"
    lat = 17.3850
    lon = 78.4867

    # 1. Authoritative timestamp format check
    ts = get_backend_timestamp()
    assert len(ts) == 19, f"Timestamp format invalid: {ts}"
    assert ts[4] == "-" and ts[7] == "-" and ts[10] == " " and ts[13] == ":" and ts[16] == ":", f"Invalid format: {ts}"
    print(f"  [PASS] Backend system clock generated timestamp: '{ts}'")

    # 2. Dynamic packet generation
    pkt_str, pkt_bytes, pkt_ts = generate_packet(template, imei, lat, lon)
    assert imei in pkt_str, "IMEI not found in generated packet"
    assert "17.385" in pkt_str, "Latitude not substituted properly"
    assert "78.4867" in pkt_str, "Longitude not substituted properly"
    assert pkt_ts in pkt_str, "Authoritative timestamp not substituted properly"
    assert "{IMEI}" not in pkt_str, "Unsubstituted placeholder remaining"
    assert "{LATITUDE}" not in pkt_str, "Unsubstituted placeholder remaining"
    assert "{LONGITUDE}" not in pkt_str, "Unsubstituted placeholder remaining"
    assert "{TIMESTAMP}" not in pkt_str, "Unsubstituted placeholder remaining"
    assert len(pkt_bytes) == len(pkt_str.encode("utf-8"))
    print(f"  [PASS] Successfully generated dynamic packet: '{pkt_str}' ({len(pkt_bytes)} bytes)")

    # 3. Dynamic values update verification
    new_imei = "111112222233333"
    new_lat = 40.7128
    new_lon = -74.0060
    new_pkt, _, _ = generate_packet(template, new_imei, new_lat, new_lon)
    assert new_imei in new_pkt and "40.7128" in new_pkt and "-74.006" in new_pkt
    print("  [PASS] Changing IMEI, Latitude, Longitude properly updates generated packet.")

    # 4. JSON template support
    json_tpl = '{"imei":"{IMEI}","lat":{LATITUDE},"lon":{LONGITUDE},"time":"{TIMESTAMP}"}'
    json_pkt, _, _ = generate_packet(json_tpl, imei, lat, lon)
    parsed = json.loads(json_pkt)
    assert parsed["imei"] == imei
    assert parsed["lat"] == 17.385
    assert parsed["lon"] == 78.4867
    print("  [PASS] JSON IoT payload generation and parsing verified.")

    # 5. AIS-140 $PVT packet generation with Vehicle No, Date and Time placeholders
    ais_tpl = "$PVT,BSTPL,BSTV1.0,NR,01,L,{IMEI},{VEHICLE_NO},1,{DATE_DDMMYYYY},{TIME_HHMMSS},{LATITUDE},N,{LONGITUDE},E,000.00,251,28,0496,0.00,0.62,airtel,1,1,15.44,4.2,0,O,28,404,49,4b3d,dea1b17,dea1b16,4b3d,93,dea1b16,4b3d,94,dc01a0d,4b3d,87,dea1b21,4b3d,92,0000,00,000283,240*"
    ais_pkt, _, _ = generate_packet(
        ais_tpl,
        imei="867253040182901",
        latitude=26.9124,
        longitude=75.7873,
        vehicle_no="RJ40GA5790",
        date_str="2026-11-25",
        utc_time_str="11:58:00"
    )
    assert "867253040182901" in ais_pkt
    assert "RJ40GA5790" in ais_pkt
    assert "25112026" in ais_pkt
    assert "115800" in ais_pkt
    assert "26.9124" in ais_pkt
    assert "75.7873" in ais_pkt
    assert "{IMEI}" not in ais_pkt and "{VEHICLE_NO}" not in ais_pkt and "{DATE_DDMMYYYY}" not in ais_pkt and "{TIME_HHMMSS}" not in ais_pkt
    print(f"  [PASS] AIS-140 $PVT packet format successfully generated: '{ais_pkt[:80]}...'")

    # 6. Empty template rejection
    try:
        generate_packet("   ", imei, lat, lon)
        assert False, "Should have raised PacketGenerationError for empty template"
    except PacketGenerationError:
        print("  [PASS] Rejected empty packet template.")

def test_security_allowlist():
    print("\n=== Test 2: Destination IP Security Allowlist ===")
    import config

    # 1. Test user destination 183.82.100.200 is allowed
    allowed, msg = is_destination_allowed("183.82.100.200")
    assert allowed, f"183.82.100.200 should be permitted: {msg}"
    print("  [PASS] Destination IP 183.82.100.200 is permitted.")

    allowed, _ = is_destination_allowed("127.0.0.1")
    assert allowed, "127.0.0.1 loopback should be allowed"

    # 2. Test allowlist policy when strictly enabled
    orig_allow_all = config.ALLOW_ALL_DESTINATIONS
    orig_allowlist = config.IP_ALLOWLIST_ENABLED
    try:
        config.ALLOW_ALL_DESTINATIONS = False
        config.IP_ALLOWLIST_ENABLED = True

        allowed_custom, _ = is_destination_allowed("183.82.100.200")
        assert allowed_custom, "183.82.100.200 should match allowed CIDR"

        allowed_wan, reason = is_destination_allowed("8.8.8.8")
        assert not allowed_wan, "Unlisted WAN IP should be blocked when allowlist is active"
        print(f"  [PASS] Security policy allowlist verified when active: {reason[:65]}...")
    finally:
        config.ALLOW_ALL_DESTINATIONS = orig_allow_all
        config.IP_ALLOWLIST_ENABLED = orig_allowlist

def test_tcp_transmission():
    print("\n=== Test 3: Live Local TCP Transmission & Reception ===")
    test_port = 19871
    stop_event = threading.Event()
    server_thread = threading.Thread(target=run_mock_tcp_server, args=("127.0.0.1", test_port, stop_event), daemon=True)
    server_thread.start()
    time.sleep(0.1)  # Allow socket to bind

    try:
        template = "IMEI={IMEI},LAT={LATITUDE},LONG={LONGITUDE},TIME={TIMESTAMP}"
        imei = "123456789012345"
        pkt_str, pkt_bytes, _ = generate_packet(template, imei, 17.3850, 78.4867)

        # Transmit via TCP
        result = send_tcp_packet("127.0.0.1", test_port, pkt_bytes, timeout=3.0)
        assert result["success"] is True
        assert result["status"] == "Sent Successfully"
        assert result["protocol"] == "TCP"
        assert result["bytes_transmitted"] == len(pkt_bytes)
        print(f"  [PASS] TCP client sent {result['bytes_transmitted']} bytes in {result['total_time_ms']}ms.")

        # Verify receiver got the packet
        time.sleep(0.1)
        assert len(tcp_received_packets) == 1, f"Expected 1 TCP packet received, got {len(tcp_received_packets)}"
        assert tcp_received_packets[0] == pkt_str, f"Packet mismatch: expected '{pkt_str}', got '{tcp_received_packets[0]}'"
        print(f"  [PASS] Mock TCP Server received exact packet: '{tcp_received_packets[0]}'")

    finally:
        stop_event.set()
        server_thread.join(timeout=1.0)

def test_udp_transmission():
    print("\n=== Test 4: Live Local UDP Transmission & Reception ===")
    test_port = 19872
    stop_event = threading.Event()
    server_thread = threading.Thread(target=run_mock_udp_server, args=("127.0.0.1", test_port, stop_event), daemon=True)
    server_thread.start()
    time.sleep(0.1)

    try:
        template = "IMEI={IMEI},LAT={LATITUDE},LONG={LONGITUDE},TIME={TIMESTAMP}"
        imei = "999888777666555"
        pkt_str, pkt_bytes, _ = generate_packet(template, imei, 12.9716, 77.5946)

        # Transmit via UDP
        result = send_udp_packet("127.0.0.1", test_port, pkt_bytes, timeout=3.0)
        assert result["success"] is True
        assert result["status"] == "Sent Successfully"
        assert result["protocol"] == "UDP"
        assert result["bytes_transmitted"] == len(pkt_bytes)
        assert "UDP is connectionless" in result["delivery_guarantee"]
        print(f"  [PASS] UDP client handed {result['bytes_transmitted']} bytes to network stack.")

        # Verify receiver got the datagram
        time.sleep(0.1)
        assert len(udp_received_packets) == 1, f"Expected 1 UDP packet received, got {len(udp_received_packets)}"
        assert udp_received_packets[0] == pkt_str, f"Datagram mismatch: expected '{pkt_str}', got '{udp_received_packets[0]}'"
        print(f"  [PASS] Mock UDP Server received exact datagram: '{udp_received_packets[0]}'")

    finally:
        stop_event.set()
        server_thread.join(timeout=1.0)

def test_connection_testing():
    print("\n=== Test 5: Connection Reachability Testing ===")
    # 1. Closed TCP port check
    closed_port = 19999
    res = test_socket_reachability("127.0.0.1", closed_port, "TCP", timeout=1.0)
    assert res["success"] is False
    assert res["status"] in ("Connection Failed", "Timeout")
    print(f"  [PASS] Connection test to closed TCP port correctly failed with status '{res['status']}'.")

    # 2. Open TCP port check
    test_port = 19873
    stop_event = threading.Event()
    server_thread = threading.Thread(target=run_mock_tcp_server, args=("127.0.0.1", test_port, stop_event), daemon=True)
    server_thread.start()
    time.sleep(0.1)

    try:
        res = test_socket_reachability("127.0.0.1", test_port, "TCP", timeout=1.0)
        assert res["success"] is True
        assert res["status"] == "Connected"
        print(f"  [PASS] Connection test to open TCP port succeeded (Latency: {res['latency_ms']}ms).")
    finally:
        stop_event.set()
        server_thread.join(timeout=1.0)

    # 3. UDP route check
    res_udp = test_socket_reachability("127.0.0.1", 19874, "UDP", timeout=1.0)
    assert res_udp["success"] is True
    assert res_udp["status"] == "Ready"
    print("  [PASS] UDP socket test succeeded with connectionless notice.")

def test_error_handling_and_timeouts():
    print("\n=== Test 6: Socket Error Handling & Timeouts ===")
    # Send TCP to closed port
    closed_port = 19998
    try:
        send_tcp_packet("127.0.0.1", closed_port, b"test_data", timeout=1.0)
        assert False, "Should have raised SocketTransmissionError"
    except SocketTransmissionError as e:
        assert e.status_code in ("Connection Failed", "Timeout")
        print(f"  [PASS] SocketTransmissionError properly raised on unreachable target: {e.status_code}")

def test_fastapi_endpoints():
    print("\n=== Test 7: FastAPI REST Endpoints via Direct Async Calls & Uvicorn ===")
    import asyncio
    import config
    from main import (
        send_packet_endpoint, test_connection_endpoint, preview_packet_endpoint,
        get_system_info, get_history_endpoint, clear_history_endpoint,
        parse_vehicles_endpoint,
        PacketSendRequest, ConnectionTestRequest, PacketPreviewRequest, VehicleFileParseRequest
    )
    from fastapi import HTTPException
    from pydantic import ValidationError

    async def run_async_endpoint_tests():
        # 1. Test frontend asset serving
        from main import serve_index, serve_style, serve_script
        res_index = await serve_index()
        assert Path(res_index.path).exists(), "index.html file missing"
        assert "html" in res_index.media_type, f"Invalid index media type: {res_index.media_type}"

        res_style = await serve_style()
        assert Path(res_style.path).exists(), "style.css file missing"
        assert "css" in res_style.media_type, f"Invalid css media type: {res_style.media_type}"

        res_script = await serve_script()
        assert Path(res_script.path).exists(), "script.js file missing"
        assert "javascript" in res_script.media_type, f"Invalid script media type: {res_script.media_type}"
        print(f"  [PASS] Frontend static assets (/index.html, /style.css, /script.js) properly resolved.")

        # 2. Test /info
        info = await get_system_info()
        assert info["status"] == "online"
        assert "backend_time" in info
        assert "lan_ip" in info
        assert "mobile_url" in info
        assert "mock_receiver_port" in info
        assert info["default_timeout_seconds"] == 4.0
        print(f"  [PASS] GET /info returned backend clock: {info['backend_time']}, LAN IP: {info['lan_ip']}, Default Timeout: {info['default_timeout_seconds']}s")

        # Test /mock-receiver/status
        from main import get_mock_receiver_status, start_custom_listener, StartListenerRequest
        rec_status = await get_mock_receiver_status()
        assert "active" in rec_status
        assert "port" in rec_status
        assert rec_status["port"] == 8080
        print(f"  [PASS] GET /mock-receiver/status returned active={rec_status['active']}, port={rec_status['port']}")

        # Test POST /mock-receiver/listen on custom port (e.g. 2013)
        listen_res = await start_custom_listener(StartListenerRequest(port=2013))
        assert listen_res["success"] is True
        assert listen_res["port"] == 2013
        assert 2013 in listen_res["active_ports"]
        print(f"  [PASS] POST /mock-receiver/listen dynamically bound custom port 2013.")

        # Test /qr-code
        from main import get_qr_code as qr_endpoint
        qr_res = await qr_endpoint()
        assert qr_res.media_type == "image/svg+xml"
        assert b"<svg" in qr_res.body
        print(f"  [PASS] GET /qr-code generated valid SVG QR code ({len(qr_res.body)} bytes) for {info['mobile_url']}.")

        # 3. Test /preview-packet
        preview_req = PacketPreviewRequest(
            imei="123456789012345",
            latitude=17.3850,
            longitude=78.4867,
            packet_template="IMEI={IMEI},LAT={LATITUDE},LONG={LONGITUDE},TIME={TIMESTAMP}"
        )
        preview_res = await preview_packet_endpoint(preview_req)
        assert "preview" in preview_res
        assert "estimated_bytes" in preview_res
        print(f"  [PASS] POST /preview-packet returned: '{preview_res['preview']}'")

        # 3. Test /send-packet with mock TCP receiver
        test_port = 19875
        stop_event = threading.Event()
        server_thread = threading.Thread(target=run_mock_tcp_server, args=("127.0.0.1", test_port, stop_event), daemon=True)
        server_thread.start()
        time.sleep(0.1)

        try:
            send_req = PacketSendRequest(
                ip_address="127.0.0.1",
                port=test_port,
                protocol="TCP",
                imei="123456789012345",
                latitude=17.3850,
                longitude=78.4867,
                packet_template="IMEI={IMEI},LAT={LATITUDE},LONG={LONGITUDE},TIME={TIMESTAMP}"
            )
            send_res = await send_packet_endpoint(send_req)
            assert send_res["success"] is True
            assert send_res["status"] == "Sent Successfully"
            assert send_res["bytes_transmitted"] > 0
            assert "timestamp" in send_res
            print(f"  [PASS] POST /send-packet transmitted {send_res['bytes_transmitted']} bytes at {send_res['timestamp']}.")

            # Plain "hello" message test
            send_hello_req = PacketSendRequest(
                ip_address="127.0.0.1",
                port=test_port,
                protocol="TCP",
                packet_template="hello"
            )
            send_hello_res = await send_packet_endpoint(send_hello_req)
            assert send_hello_res["success"] is True
            assert send_hello_res["packet_data"] == "hello"
            assert send_hello_res["bytes_transmitted"] == 5
            print("  [PASS] POST /send-packet successfully transmitted plain message 'hello' (5 bytes).")

            # AIS-140 Transmission test with vehicle_no, date, utc_time
            send_ais_req = PacketSendRequest(
                ip_address="127.0.0.1",
                port=test_port,
                protocol="TCP",
                imei="867253040182901",
                vehicle_no="RJ40GA5790",
                date="2026-11-25",
                utc_time="11:58:00",
                latitude=26.9124,
                longitude=75.7873,
                packet_template="$PVT,BSTPL,BSTV1.0,NR,01,L,{IMEI},{VEHICLE_NO},1,{DATE_DDMMYYYY},{TIME_HHMMSS},{LATITUDE},N,{LONGITUDE},E*"
            )
            send_ais_res = await send_packet_endpoint(send_ais_req)
            assert send_ais_res["success"] is True
            assert "RJ40GA5790" in send_ais_res["packet_data"]
            assert "25112026" in send_ais_res["packet_data"]
            assert "115800" in send_ais_res["packet_data"]
            print("  [PASS] POST /send-packet successfully transmitted AIS-140 packet with vehicle, date, and UTC time.")

            # DNS Hostname test: sending to "localhost"
            send_dns_req = PacketSendRequest(
                ip_address="localhost",
                port=test_port,
                protocol="TCP",
                packet_template="hello from DNS"
            )
            send_dns_res = await send_packet_endpoint(send_dns_req)
            assert send_dns_res["success"] is True
            assert send_dns_res["packet_data"] == "hello from DNS"
            print("  [PASS] POST /send-packet successfully resolved DNS hostname 'localhost' and transmitted payload.")
        finally:
            stop_event.set()
            server_thread.join(timeout=1.0)

        # Test POST /parse-vehicles
        csv_sample = "imei,vehicle_no\n867253040182901,RJ40GA5790\n867253040182902,DL01AB1234"
        parse_res = await parse_vehicles_endpoint(VehicleFileParseRequest(content=csv_sample, filename="sample.csv"))
        assert parse_res["success"] is True
        assert parse_res["count"] == 2
        assert parse_res["vehicles"][0]["imei"] == "867253040182901"
        assert parse_res["vehicles"][0]["vehicle_no"] == "RJ40GA5790"
        print(f"  [PASS] POST /parse-vehicles parsed {parse_res['count']} vehicles from CSV content.")

        # 4. Test /history
        hist_data = await get_history_endpoint()
        assert len(hist_data["history"]) >= 1
        print(f"  [PASS] GET /history returned {len(hist_data['history'])} records.")

        # 5. Test validation failure on invalid IMEI (14 digits)
        try:
            PacketSendRequest(
                ip_address="127.0.0.1",
                port=8080,
                protocol="TCP",
                imei="12345678901234",  # 14 digits
                latitude=17.3850,
                longitude=78.4867,
                packet_template="IMEI={IMEI}"
            )
            assert False, "Should have raised Pydantic ValidationError for 14-digit IMEI"
        except ValidationError:
            print("  [PASS] Pydantic rejected invalid 14-digit IMEI.")

        # 6. Test security allowlist rejection for public IP when allowlist mode is enabled
        orig_allow = config.ALLOW_ALL_DESTINATIONS
        orig_list = config.IP_ALLOWLIST_ENABLED
        try:
            config.ALLOW_ALL_DESTINATIONS = False
            config.IP_ALLOWLIST_ENABLED = True
            blocked_req = PacketSendRequest(
                ip_address="8.8.8.8",
                port=8080,
                protocol="TCP",
                imei="123456789012345",
                latitude=17.3850,
                longitude=78.4867,
                packet_template="IMEI={IMEI}"
            )
            await send_packet_endpoint(blocked_req)
            assert False, "Should have raised HTTPException 403 Forbidden"
        except HTTPException as exc:
            assert exc.status_code == 403
            print("  [PASS] POST /send-packet rejected unauthorized destination with 403 Forbidden.")
        finally:
            config.ALLOW_ALL_DESTINATIONS = orig_allow
            config.IP_ALLOWLIST_ENABLED = orig_list

    asyncio.run(run_async_endpoint_tests())

if __name__ == "__main__":
    print("Starting IoT Device Packet Sender Verification Suite...\n")
    test_packet_generation()
    test_security_allowlist()
    test_tcp_transmission()
    test_udp_transmission()
    test_connection_testing()
    test_error_handling_and_timeouts()
    test_fastapi_endpoints()
    print("\n========================================================")
    print("ALL 7 TEST SUITES PASSED SUCCESSFULLY! (100% VERIFIED)")
    print("========================================================")
