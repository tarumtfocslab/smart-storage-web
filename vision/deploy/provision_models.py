"""Provision the exact reviewed bundle; never replace an existing installation.

Uses only the standard library. Downloads are untrusted until their SHA-256
matches models/required-models.json. --bundle supports an offline recovery copy.
"""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
LOCK = ROOT / 'models/required-models.json'


def entries(manifest):
    for role in ('Front', 'Back'):
        spec = manifest[role]
        yield role, 'model.json', spec['model']
        yield role, 'metadata.json', spec['metadata']
        for weight in spec['weights']:
            yield role, weight['name'].removeprefix('./'), weight
    yield 'pose', 'yolo11n-pose.onnx', manifest['pose']


def checked_path(folder, entry):
    path = (folder / entry['path']).resolve()
    if not path.is_relative_to(folder.resolve()):
        raise ValueError('Model path escapes bundle')
    return path


def checked_bytes(data, entry):
    if hashlib.sha256(data).hexdigest() != entry['sha256']:
        raise ValueError('Model hash mismatch; recover the reviewed bundle, do not update the lock to bypass verification')
    return data


def verify(folder, manifest):
    installed = json.loads((folder / 'manifest.json').read_text(encoding='utf-8-sig'))
    if installed != manifest:
        raise ValueError('Installed manifest differs from the reviewed lock')
    for _, _, entry in entries(manifest):
        checked_bytes(checked_path(folder, entry).read_bytes(), entry)


def provision(destination, manifest, bundle=None):
    destination = destination.resolve()
    if destination.exists():
        raise ValueError('Destination exists; use --verify or choose a new empty destination')
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='model-bootstrap-', dir=destination.parent) as temporary:
        staging = Path(temporary) / 'bundle'
        staging.mkdir()
        for role, name, entry in entries(manifest):
            if bundle is not None:
                data = checked_path(bundle, entry).read_bytes()
            elif role == 'pose':
                data = (ROOT / 'models/yolo11n-pose.onnx').read_bytes()
            else:
                request = urllib.request.Request(manifest[role]['source'].rstrip('/') + '/' + name)
                with urllib.request.urlopen(request, timeout=30) as response:
                    data = response.read(50_000_001)
                if len(data) > 50_000_000:
                    raise ValueError('Model download exceeds size limit')
            target = checked_path(staging, entry)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(checked_bytes(data, entry))
        (staging / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
        verify(staging, manifest)
        staging.rename(destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--destination', type=Path, default=ROOT / '.runtime/edge-models')
    parser.add_argument('--bundle', type=Path, help='Offline directory containing the reviewed model files')
    parser.add_argument('--verify', action='store_true', help='Check an existing bundle without modifying it')
    args = parser.parse_args()
    try:
        manifest = json.loads(LOCK.read_text(encoding='utf-8-sig'))
        if args.verify:
            verify(args.destination, manifest)
        else:
            provision(args.destination, manifest, args.bundle)
    except (OSError, ValueError, KeyError, urllib.error.URLError):
        # Avoid exposing source URLs or raw exception bodies.
        print('Model provisioning failed: check destination, connectivity and reviewed hashes. See docs/MAINTENANCE.md.')
        return 1
    print('Reviewed model bundle verified.' if args.verify else 'Reviewed model bundle provisioned.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
