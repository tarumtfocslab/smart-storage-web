"""Display-only transport health; never inventory authority."""
import time
from .camera_slots import SLOTS


def shelf_transport_health(row, nodes, broker_connected, ttl, now=None):
    now = time.time() if now is None else now
    identities = [slot['device_id'] for slot in SLOTS if slot['shelf_id'] == row.get('shelf_id')]
    if not identities:
        identities = [row.get('mqtt_client_id'), row.get('secondary_mqtt_client_id')]
    fresh = sum(bool(identity and broker_connected and
                     0 <= now - nodes.get(identity, {}).get('mqtt_observed_at', 0) <= ttl)
                for identity in identities)
    observed = row.get('observed_at')
    recent_http = isinstance(observed, (int, float)) and 0 <= now - observed <= ttl
    return {'mqtt_cameras_online': fresh, 'mqtt_cameras_expected': 2,
            'http_capture_recent': recent_http}
