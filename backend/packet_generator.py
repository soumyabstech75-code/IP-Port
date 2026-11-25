"""Dynamic IoT packet generation module.

Handles placeholder validation, dynamic replacement of {IMEI}, {VEHICLE_NO},
{DATE}, {UTC_TIME}, {DATE_DDMMYYYY}, {TIME_HHMMSS}, {LATITUDE}, {LONGITUDE},
and authoritative backend system clock {TIMESTAMP}.
"""

from datetime import datetime, timezone
import re
from typing import Tuple, Dict, Any, List
from config import TIMESTAMP_FORMAT, MAX_PACKET_SIZE_BYTES

SUPPORTED_PLACEHOLDERS = {
    "{IMEI}",
    "{VEHICLE_NO}",
    "{VEHICLE}",
    "{DATE}",
    "{DATE_DDMMYYYY}",
    "{TIME}",
    "{UTC_TIME}",
    "{TIME_HHMMSS}",
    "{LATITUDE}",
    "{LAT}",
    "{LONGITUDE}",
    "{LONG}",
    "{LON}",
    "{TIMESTAMP}"
}

class PacketGenerationError(Exception):
    """Custom exception raised when packet generation fails validation."""
    pass

def get_backend_timestamp() -> str:
    """Generates the authoritative timestamp from the Python backend system clock.
    Uses the host server's configured local timezone in YYYY-MM-DD HH:MM:SS format.
    """
    return datetime.now().strftime(TIMESTAMP_FORMAT)

def format_date_values(date_str: str | None = None) -> Tuple[str, str]:
    """Formats date into standard (YYYY-MM-DD) and AIS-140 (DDMMYYYY) formats.
    Defaults to current UTC date if not supplied.
    """
    now_utc = datetime.now(timezone.utc)
    if not date_str or not str(date_str).strip():
        return now_utc.strftime("%Y-%m-%d"), now_utc.strftime("%d%m%Y")

    cleaned = str(date_str).strip()
    # Try YYYY-MM-DD
    try:
        dt = datetime.strptime(cleaned, "%Y-%m-%d")
        return dt.strftime("%Y-%m-%d"), dt.strftime("%d%m%Y")
    except ValueError:
        pass

    # Try DDMMYYYY
    if re.fullmatch(r"^\d{8}$", cleaned):
        try:
            dt = datetime.strptime(cleaned, "%d%m%Y")
            return dt.strftime("%Y-%m-%d"), cleaned
        except ValueError:
            return cleaned, cleaned

    # Try DD-MM-YYYY or DD/MM/YYYY
    for fmt in ("%d-%m-%Y", "%d/%m/%Y"):
        try:
            dt = datetime.strptime(cleaned, fmt)
            return dt.strftime("%Y-%m-%d"), dt.strftime("%d%m%Y")
        except ValueError:
            pass

    return cleaned, cleaned.replace("-", "").replace("/", "")

def format_time_values(time_str: str | None = None) -> Tuple[str, str]:
    """Formats time into standard (HH:MM:SS) and AIS-140 (HHMMSS) formats.
    Defaults to current UTC time if not supplied.
    """
    now_utc = datetime.now(timezone.utc)
    if not time_str or not str(time_str).strip():
        return now_utc.strftime("%H:%M:%S"), now_utc.strftime("%H%M%S")

    cleaned = str(time_str).strip()
    # Try HH:MM:SS or HH:MM
    for fmt in ("%H:%M:%S", "%H:%M"):
        try:
            dt = datetime.strptime(cleaned, fmt)
            return dt.strftime("%H:%M:%S"), dt.strftime("%H%M%S")
        except ValueError:
            pass

    # Try HHMMSS
    if re.fullmatch(r"^\d{6}$", cleaned):
        return f"{cleaned[:2]}:{cleaned[2:4]}:{cleaned[4:]}", cleaned

    return cleaned, cleaned.replace(":", "")

def inspect_placeholders(template: str) -> Dict[str, Any]:
    """Finds all placeholder patterns in the format {VAR_NAME} in the template.
    Returns present supported placeholders, missing supported placeholders,
    and any unrecognized placeholders.
    """
    found = set(re.findall(r"\{[A-Za-z0-9_]+\}", template))
    recognized = found.intersection(SUPPORTED_PLACEHOLDERS)
    unrecognized = found.difference(SUPPORTED_PLACEHOLDERS)
    missing = SUPPORTED_PLACEHOLDERS.difference(recognized)

    return {
        "found": list(found),
        "recognized": list(recognized),
        "unrecognized": list(unrecognized),
        "missing": list(missing)
    }

def generate_packet(
    template: str,
    imei: str,
    latitude: float,
    longitude: float,
    vehicle_no: str = "",
    date_str: str | None = None,
    utc_time_str: str | None = None,
    custom_timestamp: str | None = None,
    encoding: str = "utf-8"
) -> Tuple[str, bytes, str]:
    """Generates a complete packet by substituting dynamic parameters.

    Args:
        template: Raw packet template containing placeholders.
        imei: 15-digit device IMEI string.
        latitude: Floating point latitude (-90 to +90).
        longitude: Floating point longitude (-180 to +180).
        vehicle_no: Optional vehicle registration number (e.g. RJ40GA5790).
        date_str: Selected date (YYYY-MM-DD or DDMMYYYY).
        utc_time_str: Selected UTC time (HH:MM:SS or HHMMSS).
        custom_timestamp: Optional fixed timestamp (primarily for preview/testing).
                          If None, authoritative backend system time is generated.
        encoding: String encoding format (default utf-8).

    Returns:
        Tuple of (packet_string, packet_bytes, authoritative_timestamp)

    Raises:
        PacketGenerationError: If template is empty or packet exceeds size limit.
    """
    if not template or not template.strip():
        raise PacketGenerationError("Packet template cannot be empty.")

    # Generate authoritative backend timestamp if not explicitly supplied
    timestamp = custom_timestamp if custom_timestamp is not None else get_backend_timestamp()

    # Format numeric coordinates cleanly (preserving user float precision, up to 6 decimal places if needed)
    lat_str = f"{latitude:.6f}".rstrip("0").rstrip(".") if isinstance(latitude, float) else str(latitude)
    lon_str = f"{longitude:.6f}".rstrip("0").rstrip(".") if isinstance(longitude, float) else str(longitude)

    # Format date and UTC time components
    date_std, date_ddmmyyyy = format_date_values(date_str)
    time_std, time_hhmmss = format_time_values(utc_time_str)

    veh_str = str(vehicle_no).strip() if vehicle_no else ""

    # Perform flexible, case-insensitive placeholder replacements
    patterns = [
        (r"\{imei\}", str(imei).strip()),
        (r"\{vehicle_no\}", veh_str),
        (r"\{vehicle\}", veh_str),
        (r"\{date_ddmmyyyy\}", date_ddmmyyyy),
        (r"\{date\}", date_std),
        (r"\{time_hhmmss\}", time_hhmmss),
        (r"\{utc_time\}", time_std),
        (r"\{time\}", time_std),
        (r"\{latitude\}", lat_str),
        (r"\{lat\}", lat_str),
        (r"\{longitude\}", lon_str),
        (r"\{long\}", lon_str),
        (r"\{lon\}", lon_str),
        (r"\{timestamp\}", timestamp)
    ]

    result = template
    for pattern, val in patterns:
        result = re.sub(pattern, val, result, flags=re.IGNORECASE)

    # If it is an AIS-140 $PVT packet, also guarantee that fields 6, 7, 9, 10, 11, 13 match the user's kept values
    if result.startswith("$PVT,") and "," in result:
        fields = result.split(",")
        if len(fields) >= 14:
            if imei and (fields[6] != str(imei).strip() or "{" in fields[6]):
                fields[6] = str(imei).strip()
            if veh_str and (fields[7] != veh_str or "{" in fields[7]):
                fields[7] = veh_str
            if date_ddmmyyyy and (fields[9] != date_ddmmyyyy or "{" in fields[9]):
                fields[9] = date_ddmmyyyy
            if time_hhmmss and (fields[10] != time_hhmmss or "{" in fields[10]):
                fields[10] = time_hhmmss
            if lat_str and (fields[11] != lat_str or "{" in fields[11]):
                fields[11] = lat_str
            if lon_str and (fields[13] != lon_str or "{" in fields[13]):
                fields[13] = lon_str
            result = ",".join(fields)

    try:
        packet_bytes = result.encode(encoding)
    except Exception as exc:
        raise PacketGenerationError(f"Failed to encode packet into {encoding}: {str(exc)}")

    if len(packet_bytes) > MAX_PACKET_SIZE_BYTES:
        raise PacketGenerationError(
            f"Generated packet size ({len(packet_bytes)} bytes) exceeds maximum allowable limit of {MAX_PACKET_SIZE_BYTES} bytes."
        )

    return result, packet_bytes, timestamp
