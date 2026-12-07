
"""Main FastAPI application for IoT Device Packet Sender.

Provides REST APIs for:
- Packet generation and transmission (/send-packet)
- Destination reachability testing (/test-connection)
- Dynamic template preview (/preview-packet)
- Transmission history (/history)
- Application metadata and health (/info)
Serves static frontend files for a full turnkey experience.
"""

import os
import sys
import re
import socket
import threading
import ipaddress
from typing import Literal, Optional, List, Dict, Any
from datetime import datetime
from pathlib import Path

# Ensure backend directory is in sys.path so imports work regardless of working directory (e.g. on Render)
backend_dir = Path(__file__).resolve().parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, Field, field_validator, model_validator

from config import (
    HOST, PORT, DEFAULT_SOCKET_TIMEOUT, MAX_SOCKET_TIMEOUT,
    MAX_PACKET_SIZE_BYTES, is_destination_allowed, IP_ALLOWLIST_ENABLED
)
from packet_generator import (
    generate_packet, get_backend_timestamp, inspect_placeholders, PacketGenerationError
)
from socket_sender import (
    send_tcp_packet, send_udp_packet, test_socket_reachability, SocketTransmissionError
)

app = FastAPI(
    title="IoT Device Packet Sender API",
    description="Backend service for dynamic IoT packet generation and TCP/UDP socket transmission.",
    version="1.0.0"
)

# Enable CORS for cross-origin frontend support
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory transmission history ring-buffer (max 100 entries)
TRANSMISSION_HISTORY: List[Dict[str, Any]] = []
MAX_HISTORY_ENTRIES = 100

def record_history(entry: Dict[str, Any]):
    TRANSMISSION_HISTORY.insert(0, entry)
    if len(TRANSMISSION_HISTORY) > MAX_HISTORY_ENTRIES:
        TRANSMISSION_HISTORY.pop()

# --- Built-in Local Test Receiver (Zero-Config Immediate Testing) ---
MOCK_RECEIVER_PORT = int(os.getenv("MOCK_RECEIVER_PORT", "8080"))
RECEIVED_MOCK_PACKETS: List[Dict[str, Any]] = []
_active_mock_ports: set = set()
_mock_receiver_running = False

def start_embedded_mock_receiver(port: int = 8080):
    """Starts background TCP and UDP mock listener on the specified port for turnkey zero-config testing."""
    global _mock_receiver_running
    if port in _active_mock_ports:
        return

    def tcp_listener():
        try:
            srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            srv.bind(("0.0.0.0", port))
            srv.listen(10)
            _active_mock_ports.add(port)
            while True:
                conn, addr = srv.accept()
                try:
                    data = conn.recv(65535)
                    if data:
                        text = data.decode("utf-8", errors="replace")
                        entry = {
                            "time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                            "protocol": "TCP",
                            "sender": f"{addr[0]}:{addr[1]}",
                            "port": port,
                            "bytes": len(data),
                            "payload": text
                        }
                        RECEIVED_MOCK_PACKETS.insert(0, entry)
                        if len(RECEIVED_MOCK_PACKETS) > 50:
                            RECEIVED_MOCK_PACKETS.pop()
                except Exception:
                    pass
                finally:
                    conn.close()
        except Exception:
            pass

    def udp_listener():
        try:
            srv = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            srv.bind(("0.0.0.0", port))
            while True:
                data, addr = srv.recvfrom(65535)
                if data:
                    text = data.decode("utf-8", errors="replace")
                    entry = {
                        "time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                        "protocol": "UDP",
                        "sender": f"{addr[0]}:{addr[1]}",
                        "port": port,
                        "bytes": len(data),
                        "payload": text
                    }
                    RECEIVED_MOCK_PACKETS.insert(0, entry)
                    if len(RECEIVED_MOCK_PACKETS) > 50:
                        RECEIVED_MOCK_PACKETS.pop()
        except Exception:
            pass

    t_tcp = threading.Thread(target=tcp_listener, daemon=True)
    t_udp = threading.Thread(target=udp_listener, daemon=True)
    t_tcp.start()
    t_udp.start()
    _active_mock_ports.add(port)
    _mock_receiver_running = True

# Auto-start mock receiver on load for instant local testing
try:
    start_embedded_mock_receiver(MOCK_RECEIVER_PORT)
except Exception:
    pass

# --- Pydantic Request Models ---

def validate_destination_host(v: str) -> str:
    """Validates that a string is a valid IPv4 address, IPv6 address, or DNS hostname."""
    if not v or not v.strip():
        raise ValueError("Destination host / IP cannot be empty.")
    cleaned = v.strip()

    # Strip scheme if user pasted URL like http://localhost:8080 or tcp://broker.hivemq.com
    cleaned = re.sub(r"^[a-zA-Z]+://", "", cleaned)
    if "/" in cleaned:
        cleaned = cleaned.split("/")[0]

    # Check if valid IPv4 or IPv6 address
    try:
        ipaddress.ip_address(cleaned)
        return cleaned
    except ValueError:
        pass

    # Check RFC 1123 DNS hostname / domain name (e.g. localhost, broker.hivemq.com, gateway.local)
    hostname_regex = r"^(?=.{1,253}$)(?!-)[A-Za-z0-9-_]{1,63}(?<!-)(\.(?!-)[A-Za-z0-9-_]{1,63}(?<!-))*$"
    if re.match(hostname_regex, cleaned):
        return cleaned

    raise ValueError(
        f"'{v}' is not a valid destination. Provide a valid IPv4, IPv6, or DNS hostname (e.g. 127.0.0.1, localhost, or broker.hivemq.com)."
    )

class PacketSendRequest(BaseModel):
    ip_address: str = Field(..., description="Destination IPv4, IPv6 address, or DNS hostname")
    port: int = Field(..., ge=1, le=65535, description="Destination port (1-65535)")
    protocol: Literal["TCP", "UDP", "tcp", "udp"] = Field(..., description="Transport protocol")
    imei: Optional[str] = Field(default="123456789012345", description="15-digit device IMEI")
    vehicle_no: Optional[str] = Field(default="", description="Vehicle registration number (e.g. RJ40GA5790)")
    date: Optional[str] = Field(default=None, description="Selected date (YYYY-MM-DD or DDMMYYYY)")
    utc_time: Optional[str] = Field(default=None, description="Selected UTC time (HH:MM:SS or HHMMSS)")
    latitude: Optional[float] = Field(default=17.3850, ge=-90.0, le=90.0, description="Latitude between -90 and 90")
    longitude: Optional[float] = Field(default=78.4867, ge=-180.0, le=180.0, description="Longitude between -180 and 180")
    packet_template: str = Field(..., min_length=1, description="Packet template or custom message to transmit")
    timeout: Optional[float] = Field(default=DEFAULT_SOCKET_TIMEOUT, ge=0.1, le=MAX_SOCKET_TIMEOUT)

    @field_validator("ip_address")
    @classmethod
    def validate_ip(cls, v: str) -> str:
        return validate_destination_host(v)

    @field_validator("imei")
    @classmethod
    def validate_imei(cls, v: Optional[str]) -> str:
        if not v or not v.strip():
            return "123456789012345"
        cleaned = v.strip()
        if not re.fullmatch(r"^\d{15}$", cleaned):
            raise ValueError(f"IMEI must contain exactly 15 digits. Provided '{cleaned}' has length {len(cleaned)}.")
        return cleaned

    @field_validator("protocol")
    @classmethod
    def normalize_protocol(cls, v: str) -> str:
        return v.strip().upper()

class ConnectionTestRequest(BaseModel):
    ip_address: str = Field(..., description="Destination IPv4, IPv6 address, or DNS hostname")
    port: int = Field(..., ge=1, le=65535, description="Destination port (1-65535)")
    protocol: Literal["TCP", "UDP", "tcp", "udp"] = Field(default="TCP")
    timeout: Optional[float] = Field(default=3.0, ge=0.5, le=10.0)

    @field_validator("ip_address")
    @classmethod
    def validate_ip(cls, v: str) -> str:
        return validate_destination_host(v)

    @field_validator("protocol")
    @classmethod
    def normalize_protocol(cls, v: str) -> str:
        return v.strip().upper()

class PacketPreviewRequest(BaseModel):
    imei: str = Field(default="123456789012345")
    vehicle_no: Optional[str] = Field(default="")
    date: Optional[str] = Field(default=None)
    utc_time: Optional[str] = Field(default=None)
    latitude: float = Field(default=17.3850, ge=-90.0, le=90.0)
    longitude: float = Field(default=78.4867, ge=-180.0, le=180.0)
    packet_template: str = Field(default="IMEI={IMEI},LAT={LATITUDE},LONG={LONGITUDE},TIME={TIMESTAMP}")

class VehicleFileParseRequest(BaseModel):
    content: Optional[str] = Field(default=None, description="File text content to parse")
    file_content: Optional[str] = Field(default=None, description="Alias for content")
    filename: Optional[str] = Field(default="upload.csv")

    @model_validator(mode="after")
    def resolve_content(self):
        if not self.content and self.file_content:
            self.content = self.file_content
        if self.content is None:
            self.content = ""
        return self

# --- REST Endpoints ---

@app.post("/send-packet", status_code=status.HTTP_200_OK)
async def send_packet_endpoint(payload: PacketSendRequest):
    """Main packet generation and transmission endpoint.

    Fulfills Section 6 Backend Processing Requirements:
    1. Receive request.
    2. Validate destination IP, port, protocol, IMEI, coordinates.
    3. Check IP security allowlist.
    4. Generate current authoritative timestamp from backend clock.
    5. Dynamically replace placeholders in packet template.
    6. Convert packet to bytes.
    7. Transmit via TCP or UDP.
    8. Record and return transmission result.
    """
    # Security Allowlist check
    allowed, reason = is_destination_allowed(payload.ip_address)
    if not allowed:
        history_entry = {
            "id": len(TRANSMISSION_HISTORY) + 1,
            "timestamp": get_backend_timestamp(),
            "destination_ip": payload.ip_address,
            "destination_port": payload.port,
            "protocol": payload.protocol,
            "status": "Transmission Error",
            "bytes_transmitted": 0,
            "packet_data": None,
            "message": reason,
            "success": False
        }
        record_history(history_entry)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "status": "Transmission Error",
                "message": reason,
                "error_type": "SecurityPolicyViolation"
            }
        )

    # Generate authoritative backend timestamp and construct packet
    try:
        final_packet_str, packet_bytes, backend_timestamp = generate_packet(
            template=payload.packet_template,
            imei=payload.imei,
            latitude=payload.latitude,
            longitude=payload.longitude,
            vehicle_no=payload.vehicle_no or "",
            date_str=payload.date,
            utc_time_str=payload.utc_time
        )
    except PacketGenerationError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "status": "Transmission Error",
                "message": str(e),
                "error_type": "PacketGenerationError"
            }
        )

    # Transmit over selected socket protocol
    effective_timeout = payload.timeout or DEFAULT_SOCKET_TIMEOUT
    try:
        if payload.protocol == "TCP":
            result = send_tcp_packet(
                ip=payload.ip_address,
                port=payload.port,
                packet_bytes=packet_bytes,
                timeout=effective_timeout
            )
        else:
            result = send_udp_packet(
                ip=payload.ip_address,
                port=payload.port,
                packet_bytes=packet_bytes,
                timeout=effective_timeout
            )

        # Build response record
        response_data = {
            "id": len(TRANSMISSION_HISTORY) + 1,
            "success": True,
            "status": result["status"],  # "Sent Successfully"
            "protocol": payload.protocol,
            "destination_ip": payload.ip_address,
            "destination_port": payload.port,
            "imei": payload.imei,
            "vehicle_no": payload.vehicle_no or "",
            "date": payload.date,
            "utc_time": payload.utc_time,
            "bytes_transmitted": result["bytes_transmitted"],
            "timestamp": backend_timestamp,
            "packet_data": final_packet_str,
            "connection_time_ms": result.get("connection_time_ms", 0.0),
            "total_time_ms": result.get("total_time_ms", 0.0),
            "delivery_guarantee": result["delivery_guarantee"],
            "message": result["message"]
        }
        record_history(response_data)
        return response_data

    except SocketTransmissionError as sock_err:
        history_entry = {
            "id": len(TRANSMISSION_HISTORY) + 1,
            "timestamp": backend_timestamp,
            "destination_ip": payload.ip_address,
            "destination_port": payload.port,
            "imei": payload.imei,
            "vehicle_no": payload.vehicle_no or "",
            "protocol": payload.protocol,
            "status": sock_err.status_code,  # "Connection Failed", "Timeout", "Transmission Error"
            "bytes_transmitted": 0,
            "packet_data": final_packet_str,
            "message": sock_err.message,
            "details": sock_err.details,
            "success": False
        }
        record_history(history_entry)

        return JSONResponse(
            status_code=status.HTTP_502_BAD_GATEWAY if sock_err.status_code != "Timeout" else status.HTTP_504_GATEWAY_TIMEOUT,
            content={
                "success": False,
                "status": sock_err.status_code,
                "protocol": payload.protocol,
                "destination_ip": payload.ip_address,
                "destination_port": payload.port,
                "imei": payload.imei,
                "vehicle_no": payload.vehicle_no or "",
                "bytes_transmitted": 0,
                "timestamp": backend_timestamp,
                "packet_data": final_packet_str,
                "message": sock_err.message,
                "details": sock_err.details
            }
        )
    except Exception as generic_err:
        err_msg = f"Unexpected transmission failure: {str(generic_err)}"
        history_entry = {
            "id": len(TRANSMISSION_HISTORY) + 1,
            "timestamp": backend_timestamp,
            "destination_ip": payload.ip_address,
            "destination_port": payload.port,
            "imei": payload.imei,
            "vehicle_no": payload.vehicle_no or "",
            "protocol": payload.protocol,
            "status": "Transmission Error",
            "bytes_transmitted": 0,
            "packet_data": final_packet_str,
            "message": err_msg,
            "success": False
        }
        record_history(history_entry)

        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "success": False,
                "status": "Transmission Error",
                "protocol": payload.protocol,
                "destination_ip": payload.ip_address,
                "destination_port": payload.port,
                "imei": payload.imei,
                "vehicle_no": payload.vehicle_no or "",
                "bytes_transmitted": 0,
                "timestamp": backend_timestamp,
                "packet_data": final_packet_str,
                "message": err_msg
            }
        )

@app.post("/test-connection")
async def test_connection_endpoint(payload: ConnectionTestRequest):
    """Performs non-payload reachability test to destination IP and Port."""
    allowed, reason = is_destination_allowed(payload.ip_address)
    if not allowed:
        return JSONResponse(
            status_code=status.HTTP_403_FORBIDDEN,
            content={
                "success": False,
                "status": "Connection Failed",
                "protocol": payload.protocol,
                "destination_ip": payload.ip_address,
                "destination_port": payload.port,
                "message": reason
            }
        )

    result = test_socket_reachability(
        ip=payload.ip_address,
        port=payload.port,
        protocol=payload.protocol,
        timeout=payload.timeout or 3.0
    )
    return result

@app.post("/preview-packet")
async def preview_packet_endpoint(payload: PacketPreviewRequest):
    """Generates preview using backend system clock without transmitting."""
    try:
        backend_time = get_backend_timestamp()
        preview_str, preview_bytes, ts = generate_packet(
            template=payload.packet_template,
            imei=payload.imei,
            latitude=payload.latitude,
            longitude=payload.longitude,
            vehicle_no=payload.vehicle_no or "",
            date_str=payload.date,
            utc_time_str=payload.utc_time,
            custom_timestamp=f"{backend_time} (Current Backend Time)"
        )
        placeholders_info = inspect_placeholders(payload.packet_template)
        return {
            "preview": preview_str,
            "estimated_bytes": len(preview_bytes),
            "backend_timestamp": backend_time,
            "placeholders": placeholders_info
        }
    except Exception as e:
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={"error": str(e)}
        )

def parse_vehicles_from_text(content: str, filename: str = "upload.csv") -> List[Dict[str, str]]:
    """Extracts (imei, vehicle_no) pairs from CSV, TXT, or JSON content."""
    vehicles = []
    lines = [line.strip() for line in content.strip().splitlines() if line.strip()]
    if not lines:
        return []

    # Check if JSON
    if content.strip().startswith("[") or content.strip().startswith("{"):
        try:
            data = json.loads(content)
            if isinstance(data, list):
                for item in data:
                    if isinstance(item, dict):
                        imei = str(item.get("imei") or item.get("IMEI") or item.get("device_id") or "").strip()
                        veh = str(item.get("vehicle_number") or item.get("vehicle_no") or item.get("vehicle") or item.get("reg_no") or item.get("VEHICLE_NO") or "").strip()
                        if imei or veh:
                            vehicles.append({"imei": imei, "vehicle_no": veh})
            elif isinstance(data, dict):
                imei = str(data.get("imei") or data.get("IMEI") or "").strip()
                veh = str(data.get("vehicle_number") or data.get("vehicle_no") or "").strip()
                if imei or veh:
                    vehicles.append({"imei": imei, "vehicle_no": veh})
            if vehicles:
                return vehicles
        except Exception:
            pass

    # CSV / TSV / Delimited TXT
    import csv
    import io
    reader = csv.reader(io.StringIO(content))
    imei_idx = -1
    veh_idx = -1

    for row in reader:
        if not row:
            continue
        cleaned_row = [c.strip() for c in row if c is not None]
        if not cleaned_row:
            continue

        # Detect header row
        lower_row = [c.lower() for c in cleaned_row]
        if any(h in "".join(lower_row) for h in ("imei", "device", "veh", "reg", "plate")):
            for i, col in enumerate(lower_row):
                if "imei" in col or "device" in col:
                    imei_idx = i
                elif "veh" in col or "reg" in col or "plate" in col or "car" in col or "number" in col:
                    veh_idx = i
            continue

        # Extract values
        imei_val = ""
        veh_val = ""
        if imei_idx != -1 and veh_idx != -1 and max(imei_idx, veh_idx) < len(cleaned_row):
            imei_val = cleaned_row[imei_idx]
            veh_val = cleaned_row[veh_idx]
        elif len(cleaned_row) >= 2:
            if re.fullmatch(r"^\d{15}$", cleaned_row[0]):
                imei_val = cleaned_row[0]
                veh_val = cleaned_row[1]
            elif re.fullmatch(r"^\d{15}$", cleaned_row[1]):
                imei_val = cleaned_row[1]
                veh_val = cleaned_row[0]
            else:
                imei_val = cleaned_row[0]
                veh_val = cleaned_row[1]
        elif len(cleaned_row) == 1:
            val = cleaned_row[0]
            if re.fullmatch(r"^\d{15}$", val):
                imei_val = val
                veh_val = ""
            else:
                imei_val = ""
                veh_val = val

        imei_clean = re.sub(r"\D", "", imei_val) if re.search(r"\d{10,}", imei_val) else imei_val
        if imei_clean or veh_val:
            vehicles.append({
                "imei": imei_clean,
                "vehicle_no": veh_val.upper()
            })

    return vehicles

@app.post("/parse-vehicles")
async def parse_vehicles_endpoint(req: VehicleFileParseRequest):
    """Parses uploaded file content (CSV, TXT, JSON) into structured vehicle/IMEI list."""
    vehicles = parse_vehicles_from_text(req.content, req.filename or "upload.csv")
    return {
        "success": True,
        "count": len(vehicles),
        "vehicles": vehicles
    }

@app.get("/history")
async def get_history_endpoint():
    """Retrieves list of previous packet transmissions."""
    return {"history": TRANSMISSION_HISTORY}

@app.delete("/history")
async def clear_history_endpoint():
    """Clears transmission history."""
    TRANSMISSION_HISTORY.clear()
    return {"status": "success", "message": "Transmission history cleared."}

def get_local_lan_ip() -> str:
    """Detects the host's primary local LAN IP address on the active network interface."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.5)
        # 8.8.8.8 does not need to be reachable; kernel routing table selects local interface IP
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"

@app.get("/qr-code")
async def get_qr_code(url: Optional[str] = None):
    """Generates an SVG QR code for mobile phone scanning to preview mobile view."""
    try:
        import qrcode
        import qrcode.image.svg
        import io

        render_url = os.getenv("RENDER_EXTERNAL_URL")
        default_target = (render_url.rstrip("/") + "/") if render_url else f"http://{get_local_lan_ip()}:{PORT}/"
        target_url = url.strip() if url and url.strip() else default_target
        
        factory = qrcode.image.svg.SvgPathImage
        img = qrcode.make(target_url, image_factory=factory, box_size=10, border=2)
        buf = io.BytesIO()
        img.save(buf)
        svg_bytes = buf.getvalue()
        return Response(content=svg_bytes, media_type="image/svg+xml")
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate QR code: {str(e)}"
        )

class StartListenerRequest(BaseModel):
    port: int = Field(default=8080, ge=1, le=65535)

@app.post("/mock-receiver/listen")
async def start_custom_listener(req: StartListenerRequest):
    """Starts or adds a mock receiver listener on the requested port."""
    try:
        start_embedded_mock_receiver(req.port)
        return {
            "success": True,
            "port": req.port,
            "active_ports": sorted(list(_active_mock_ports)),
            "message": f"Built-in mock receiver is now actively listening on port {req.port} (TCP + UDP)."
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Could not bind listener to port {req.port}: {str(e)}"
        )

@app.get("/mock-receiver/status")
async def get_mock_receiver_status():
    """Returns status and recent packets captured by the built-in mock receiver."""
    return {
        "active": _mock_receiver_running,
        "port": MOCK_RECEIVER_PORT,
        "active_ports": sorted(list(_active_mock_ports)),
        "packets_count": len(RECEIVED_MOCK_PACKETS),
        "last_packet": RECEIVED_MOCK_PACKETS[0] if RECEIVED_MOCK_PACKETS else None,
        "recent_packets": RECEIVED_MOCK_PACKETS[:10]
    }

@app.get("/info")
async def get_system_info():
    """Returns backend system status, server time, LAN IP and mobile preview URL."""
    now = datetime.now()
    lan_ip = get_local_lan_ip()
    render_url = os.getenv("RENDER_EXTERNAL_URL")
    if render_url:
        mobile_url = render_url.rstrip("/") + "/"
    else:
        mobile_url = f"http://{lan_ip}:{PORT}/"

    return {
        "app_name": "IoT Device Packet Sender",
        "status": "online",
        "backend_time": now.strftime("%Y-%m-%d %H:%M:%S"),
        "timezone": str(now.astimezone().tzinfo),
        "lan_ip": lan_ip,
        "port": PORT,
        "mobile_url": mobile_url,
        "mock_receiver_active": _mock_receiver_running,
        "mock_receiver_port": MOCK_RECEIVER_PORT,
        "mock_packets_count": len(RECEIVED_MOCK_PACKETS),
        "allowlist_enabled": IP_ALLOWLIST_ENABLED,
        "max_packet_size_bytes": MAX_PACKET_SIZE_BYTES,
        "default_timeout_seconds": DEFAULT_SOCKET_TIMEOUT
    }

# Mount frontend directory for seamless web application serving
frontend_path = Path(__file__).resolve().parent.parent / "frontend"
if frontend_path.exists():
    @app.get("/")
    async def serve_index():
        return FileResponse(
            frontend_path / "index.html",
            media_type="text/html; charset=utf-8",
            headers={"Cache-Control": "no-cache"}
        )

    @app.get("/style.css")
    async def serve_style():
        return FileResponse(
            frontend_path / "style.css",
            media_type="text/css; charset=utf-8",
            headers={"Cache-Control": "no-cache"}
        )

    @app.get("/script.js")
    async def serve_script():
        return FileResponse(
            frontend_path / "script.js",
            media_type="application/javascript; charset=utf-8",
            headers={"Cache-Control": "no-cache"}
        )

    @app.get("/manifest.json")
    async def serve_manifest():
        return FileResponse(frontend_path / "manifest.json", media_type="application/manifest+json")

    # Mount static paths
    app.mount("/static", StaticFiles(directory=str(frontend_path)), name="static")
    app.mount("/", StaticFiles(directory=str(frontend_path), html=True), name="frontend_root")

if __name__ == "__main__":
    import uvicorn
    from pathlib import Path
    lan_ip = get_local_lan_ip()
    print("=" * 64)
    print("  IoT Device Packet Sender Backend Running")
    print(f"  * Laptop / Local Browser : http://127.0.0.1:{PORT}/")
    print(f"  * Mobile Phone (Wi-Fi)   : http://{lan_ip}:{PORT}/")
    if os.getenv("RENDER_EXTERNAL_URL"):
        print(f"  * Render Public Cloud URL: {os.getenv('RENDER_EXTERNAL_URL')}")
    print("=" * 64)
    app_dir = str(Path(__file__).resolve().parent)
    is_reload = os.getenv("RENDER") is None and os.getenv("ENVIRONMENT") != "production"
    uvicorn.run("main:app", host=HOST, port=PORT, reload=is_reload, app_dir=app_dir)
