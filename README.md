# IoT Device Packet Sender Web Application

A professional, responsive, and robust web application to configure IoT device parameters, dynamically generate telemetry packets with authoritative backend system timestamps, and transmit them to target destinations using TCP or UDP socket communication.

---

## 1. Architecture & Overview

The application is structured into a clean, decoupled two-tier architecture:

```
┌─────────────────────────────────────────────────────────────┐
│                 Modern Responsive Frontend                  │
│       (HTML5, CSS3 Glassmorphism/Dark UI, Vanilla JS)       │
└──────────────────────────────▲──────────────────────────────┘
                               │
                REST API (JSON over HTTP/CORS)
                - POST /send-packet
                - POST /test-connection
                - POST /preview-packet
                - GET  /history, GET /info
                               │
┌──────────────────────────────▼──────────────────────────────┐
│                    FastAPI Backend Engine                   │
│   - Strict Pydantic validation (IMEI, IP, Coordinates)      │
│   - Security allowlist enforcement                          │
│   - Authoritative Backend System Clock Timestamp            │
│   - Dynamic placeholder interpolation                       │
└──────────────────────────────▲──────────────────────────────┘
                               │
               Python Low-Level Socket Layer
                               │
            ┌──────────────────┴──────────────────┐
            ▼                                     ▼
     TCP Socket Client                     UDP Socket Client
     - IPv4 / IPv6                         - IPv4 / IPv6
     - 3-Way Handshake                     - Connectionless Datagram
     - Timeout handling                    - sendto()
     - sendall()                           - Stack handoff semantics
            │                                     │
            └──────────────────┬──────────────────┘
                               ▼
              Target IoT Destination / Gateway
```

---

## 2. Project Folder Structure

```
iot_packet_sender/
├── backend/
│   ├── main.py               # FastAPI REST API endpoints, routing, CORS & static serving
│   ├── packet_generator.py   # Dynamic template parser, placeholder replacement & timestamping
│   ├── socket_sender.py      # TCP & UDP socket transmission, timeout & error handling
│   ├── config.py             # Security policies, IP allowlists, size limits & timeouts
│   └── requirements.txt      # Python dependencies
├── frontend/
│   ├── index.html            # Semantic, accessible, responsive dashboard
│   ├── style.css             # Dark-slate theme, glowing indicators, responsive grid
│   └── script.js             # Live preview, validation, API sync & history management
├── test_suite.py             # Comprehensive automated test suite (7 verification modules)
├── mock_receiver.py          # Standalone mock TCP/UDP listener for local testing
└── README.md                 # Complete documentation and user guide
```

---

## 3. Core Features & Capabilities

### 3.1. Mobile View vs. Laptop / Desktop View
- **Mobile View (Smartphones & Tablets <= 1024px)**:
  - **Fixed Bottom Footer Navigation**: Features 4 thumb-accessible tabs anchored to the bottom of the screen:
    - **1. Send Packet** (Active screen by default): Displays only the top header, active destination banner, and **3. Packet Template & Placeholders** (`Key-Value Pair (Standard Telemetry)`, Quick Message presets `hello`, `hello + time`, `PING`, `IMEI + time`, Insert Placeholders `+{IMEI}`, `+{LATITUDE}`, `+{LONGITUDE}`, `+{TIMESTAMP}`, textarea, field hint, Repeat Mode toggle, and Action buttons: `Send Packet`, `Clear Fields`, `Reset Form`).
    - **2. Device Info**: Houses **1. Destination Configuration** (IP, Port, Timeout, TCP/UDP toggle, Test Connection button) and **2. Device Telemetry Parameters** (15-digit IMEI with randomizer, Latitude, Longitude, and City presets).
    - **3. Monitor**: Real-time live packet preview with dynamic UTF-8 byte counter, transmission status alert, connection telemetry, and **Mobile Phone Preview QR Code** card.
    - **4. History**: Live transmission history records with load-into-form, copy buttons, and real-time counter badge `0`.
- **Website / Laptop View (> 1024px)**:
  - **Standard Normal Dashboard**: Displays all cards simultaneously in an expansive dual-column grid (`col-left` and `col-right`).
  - **On-Screen QR Code Scanner**: The **Mobile Phone Preview & QR Code** card displays normally on the laptop monitor in the right column. Users can simply point their smartphone camera at their monitor to scan the QR code and immediately launch the application in mobile view on their phone!
  - **No Bottom Footer**: The mobile footer navigation bar is completely hidden (`display: none`), providing full desktop productivity with side-by-side editing, live monitoring, and history inspection.
- **Success Popup Modal**: On every successful packet transmission (e.g. sending `"hello"` or telemetry), a modal pops up with:
  - Animated pulsing emerald checkmark.
  - Transmitted payload snippet with instant copy button.
  - Destination IP, Port, and Protocol badge (TCP / UDP).
  - Bytes transmitted and round-trip latency.
  - Authoritative backend timestamp (`YYYY-MM-DD HH:MM:SS`).
  - Action buttons: "Done" and "Send Another" (automatically switches to Send Packet tab).

### 3.2. Dynamic Telemetry & Placeholders
- Supported placeholders:
  - `{IMEI}`: 15-digit device IMEI identifier.
  - `{LATITUDE}`: GPS latitude (`-90.0` to `+90.0`).
  - `{LONGITUDE}`: GPS longitude (`-180.0` to `+180.0`).
  - `{TIMESTAMP}`: Authoritative backend system clock timestamp (`YYYY-MM-DD HH:MM:SS`).
- Example template:
  ```
  IMEI={IMEI},LAT={LATITUDE},LONG={LONGITUDE},TIME={TIMESTAMP}
  ```
- Example generated packet:
  ```
  IMEI=123456789012345,LAT=17.3850,LONG=78.4867,TIME=2026-11-24 14:11:37
  ```
- **Instant Live Preview**: As the user types or selects presets, the preview automatically updates with calculated UTF-8 byte length.

### 3.2. Authoritative Backend Timestamp
- **No Browser Clock Reliance**: The packet timestamp is always generated from the backend host's system clock (`datetime.now()`) using the configured timezone.
- A fresh timestamp is generated on every single transmission execution.
- Displayed prominently in the frontend interface and embedded directly into the outgoing packet.

### 3.3. Dual Protocol Socket Transmission & DNS Hostname Support
- **Full DNS & Hostname Support**:
  - The destination field accepts **IPv4 addresses** (`127.0.0.1`, `192.168.1.100`), **IPv6 addresses** (`::1`), and **DNS Hostnames / Domain Names** (e.g., `localhost`, `broker.hivemq.com`, `test.mosquitto.org`, `gateway.local`).
  - RFC 1123 compliant validation cleans up accidental `http://` or `tcp://` prefixes.
  - Automatically resolves DNS to target IP addresses and displays both host and resolved IP in connection metrics.
- **TCP (Transmission Control Protocol)**:
  - Establishes a connection with configurable timeout via `socket.create_connection()`.
  - Transmits payload reliably using `socket.sendall()`.
  - Distinguishes transport-level connection and transmission from application-level ACK.
  - Gracefully handles connection refused, timeouts, network unreachable, and DNS resolution errors.
- **UDP (User Datagram Protocol)**:
  - Creates datagram socket and invokes `socket.sendto()` with DNS resolution.
  - Explicitly informs the user that the datagram was handed to the local networking stack without false claims of remote application-level delivery (connectionless semantics).

### 3.4. Security Allowlist & Restrictions
- Prevents the sender from being exploited as an arbitrary internet packet flooder or port scanner.
- Configurable IP allowlist (`config.py`) defaults to:
  - Loopback: `127.0.0.0/8`, `::1/128`
  - RFC 1918 Private Networks: `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`
  - Link-Local: `169.254.0.0/16`, `fe80::/10`
  - Unique Local: `fc00::/7`
- Custom subnets can be authorized via environment variable `ALLOWED_DESTINATIONS="192.168.1.0/24,10.20.0.0/16"`.
- Set `ALLOW_ALL_DESTINATIONS=true` if public internet transmission is required in controlled environments.
- Enforces strict packet size limits (`MAX_PACKET_SIZE_BYTES = 65535`).
- Safe template interpolation avoids code execution or eval vulnerabilities.

### 3.5. Interactive Dashboard Controls
- **Duplicate-Click Prevention**: Primary buttons are disabled with a visual loading spinner during active network operations.
- **Connection Test Option**: Probe destination reachability (TCP 3-way handshake or UDP route resolution) without sending payload data.
- **Configurable Repeat Mode**: Disabled by default. Can be enabled to send a sequence of packets at a configurable interval (1-60s) with an emergency abort button.
- **Preset Helpers**: One-click city coordinates (Hyderabad, Mumbai, New York, London, Tokyo), random 15-digit IMEI generator, and template format presets (Standard Key-Value, JSON, NMEA GPS, CSV).
- **Transmission History**: Displays all previous transmissions with timestamps, protocol, destination IP:port, status, bytes, and one-click copy buttons. Clear history supported.

---

## 4. Installation & Local Setup

### 4.1. Prerequisites
- Python 3.9+ (Python 3.10, 3.11, 3.12, 3.15 fully supported)
- Modern web browser (Chrome, Edge, Firefox, Safari)

### 4.2. Step-by-Step Setup

1. **Clone or Navigate to the Project Directory**:
   ```bash
   cd c:\Users\soumy\OneDrive\Documents\IP-PORT\iot_packet_sender
   ```

2. **Install Dependencies**:
   ```bash
   pip install -r backend/requirements.txt
   ```

3. **Start the FastAPI Backend & Web Application**:
   ```bash
   cd backend
   python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
   ```

4. **Access the Dashboard**:
   Open your browser and navigate to:
   ```
   http://127.0.0.1:8000
   ```
   *(The FastAPI backend automatically mounts and serves the responsive frontend dashboard).*

---

## 5. Verification & Testing

### 5.1. Running the Automated Test Suite
A comprehensive 7-stage test suite verifies packet generation, allowlist policies, mock TCP/UDP transmissions, and API endpoints:

```bash
cd c:\Users\soumy\OneDrive\Documents\IP-PORT\iot_packet_sender
python test_suite.py
```

Expected output:
```
Starting IoT Device Packet Sender Verification Suite...

=== Test 1: Dynamic Packet Generation & Authoritative Timestamp ===
  [PASS] Backend system clock generated timestamp: '2026-11-24 14:11:37'
  [PASS] Successfully generated dynamic packet: 'IMEI=987654321012345,LAT=17.385,LONG=78.4867,TIME=2026-11-24 14:11:37' (69 bytes)
  [PASS] Changing IMEI, Latitude, Longitude properly updates generated packet.
  [PASS] JSON IoT payload generation and parsing verified.
  [PASS] Rejected empty packet template.

=== Test 2: Destination IP Security Allowlist ===
  [PASS] Public WAN IP blocked as required: Security Policy: Destination IP 8.8.8.8 is not in the authorized allow...
  [PASS] Security policy allowlist verified.

=== Test 3: Live Local TCP Transmission & Reception ===
  [PASS] TCP client sent 69 bytes in 0.73ms.
  [PASS] Mock TCP Server received exact packet: 'IMEI=123456789012345,LAT=17.385,LONG=78.4867,TIME=2026-11-24 14:11:37'

=== Test 4: Live Local UDP Transmission & Reception ===
  [PASS] UDP client handed 70 bytes to network stack.
  [PASS] Mock UDP Server received exact datagram: 'IMEI=999888777666555,LAT=12.9716,LONG=77.5946,TIME=2026-11-24 14:11:38'

=== Test 5: Connection Reachability Testing ===
  [PASS] Connection test to closed TCP port correctly failed with status 'Timeout'.
  [PASS] Connection test to open TCP port succeeded (Latency: 14.35ms).
  [PASS] UDP socket test succeeded with connectionless notice.

=== Test 6: Socket Error Handling & Timeouts ===
  [PASS] SocketTransmissionError properly raised on unreachable target: Timeout

=== Test 7: FastAPI REST Endpoints via Direct Async Calls & Uvicorn ===
  [PASS] GET /info returned backend clock: 2026-11-24 14:11:41
  [PASS] POST /preview-packet returned: 'IMEI=123456789012345,LAT=17.385,LONG=78.4867,TIME=2026-11-24 14:11:41 (Current Backend Time)'
  [PASS] POST /send-packet transmitted 69 bytes at 2026-11-24 14:11:41.
  [PASS] GET /history returned 1 records.
  [PASS] Pydantic rejected invalid 14-digit IMEI.
  [PASS] POST /send-packet rejected unauthorized destination with 403 Forbidden.

========================================================
ALL 7 TEST SUITES PASSED SUCCESSFULLY! (100% VERIFIED)
========================================================
```

### 5.2. Live Interactive Testing with `mock_receiver.py`

To test transmitting packets from the web interface to a live local socket:

1. **Terminal 1: Start Mock Receiver**:
   - For TCP testing:
     ```bash
     python mock_receiver.py --proto TCP --port 8080
     ```
   - For UDP testing:
     ```bash
     python mock_receiver.py --proto UDP --port 8080
     ```

2. **Terminal 2: Start Web Backend**:
   ```bash
   cd backend
   python -m uvicorn main:app --host 127.0.0.1 --port 8000
   ```

3. **In Web Browser (`http://127.0.0.1:8000`)**:
   - Set Destination IP: `127.0.0.1`
   - Set Port: `8080`
   - Select Protocol: `TCP` (or `UDP`)
   - Click **Send Packet**.
   - Observe the live output in Terminal 1 displaying the exact received packet with the authoritative backend timestamp!

---

## 6. REST API Specification

### `POST /send-packet`
Transmits dynamic IoT telemetry packet.

**Request Body (`application/json`)**:
```json
{
  "ip_address": "127.0.0.1",
  "port": 8080,
  "protocol": "TCP",
  "imei": "123456789012345",
  "latitude": 17.3850,
  "longitude": 78.4867,
  "packet_template": "IMEI={IMEI},LAT={LATITUDE},LONG={LONGITUDE},TIME={TIMESTAMP}",
  "timeout": 5.0
}
```

**Response (`200 OK`)**:
```json
{
  "id": 1,
  "success": true,
  "status": "Sent Successfully",
  "protocol": "TCP",
  "destination_ip": "127.0.0.1",
  "destination_port": 8080,
  "bytes_transmitted": 69,
  "timestamp": "2026-11-24 14:11:37",
  "packet_data": "IMEI=123456789012345,LAT=17.385,LONG=78.4867,TIME=2026-11-24 14:11:37",
  "connection_time_ms": 0.73,
  "total_time_ms": 1.25,
  "delivery_guarantee": "Transport-level confirmed (TCP sendall completed). Application-level ACK requires receiver-specific response protocol.",
  "message": "Successfully connected to 127.0.0.1:8080 and transmitted 69 bytes over TCP."
}
```

---

## 7. Status Codes & Semantics

| Status | Badge Color | Description |
|---|---|---|
| `Ready` | Blue | System idle, ready to send or test connection. |
| `Connecting` | Amber (Pulse) | Socket connection handshake in progress. |
| `Sending` | Amber (Pulse) | Transmitting datagram/payload. |
| `Sent Successfully` | Emerald Green | TCP: `sendall()` completed; UDP: Datagram handed to network stack. |
| `Connection Failed` | Rose Red | Host unreachable, port closed, or rejected by firewall. |
| `Timeout` | Rose Red | Socket connection or transmission timeout elapsed. |
| `Transmission Error` | Rose Red | Security allowlist violation, invalid template, or network OS failure. |

---

## 8. License

Developed for IoT Device packet telemetry testing, embedded systems development, and network socket diagnostics.
