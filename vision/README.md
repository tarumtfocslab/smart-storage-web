# Smart Storage

Local Edge AI shelf monitoring with a Python HTTP bridge, Node inference worker,
three CCTVs and paired Back/Front ESP32-CAMs. Inventory exists only in bridge RAM.
Supabase stores device configuration and shelf identity; Vercel serves the dashboard.
Status: **NOT_FIELD_ACCEPTED**. No integrated RFID runtime has been verified.

## Prerequisites

- Python and Node on the bridge host, with native wheels/binaries for its OS/CPU.
  The reproducibility-tested combination is **Windows x64, Python 3.14.8,
  Node 24.21.0 and npm 11.19.0**. Use that combination for the documented pinned
  installation. The Python constraints require **Python 3.12+** (NetworkX also
  excludes 3.14.1); the worker's declared API minimum is Node 18. Those lower bounds
  do not certify untested Python/Node versions or other operating systems.
- Network access to three configured CCTVs, six fixed ESP32 slots and an MQTT broker.
  Camera registration does not prove connected hardware.
- Supabase device configuration/access and source-bound local ROI calibration.
- Internet for initial npm/Python installation, TM downloads and browser CDNs, or
  prepared dependency caches and the exact offline model bundle.

## Install and configure

Run from this component's root (`vision/`), so the bridge loads `vision/.env` rather than the host
application's root `.env`. PowerShell example (activation is unnecessary):

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r VisionValidation_Module/backend/requirements.txt -c VisionValidation_Module/backend/constraints-runtime.txt
npm.cmd ci --prefix VisionValidation_Module/edge_service
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -B deploy/provision_models.py
```

On POSIX use `.venv/bin/python`, `npm` and `cp .env.example .env`. The Python
constraints were installed successfully in an isolated fresh Windows virtualenv;
another platform/version needs installation validation before declaring it supported.
The Node lockfile pins the worker dependency tree. Optional desktop and soak tools
are described in [maintenance](docs/MAINTENANCE.md).

Edit `.env` locally. Set the Supabase URL/key and MQTT address. Bridge-served
dashboard pages obtain their public Supabase settings from `/public-config`, using
the same project URL as the bridge. Use a public publishable/anon `SUPABASE_KEY`,
or set `SUPABASE_PUBLISHABLE_KEY` separately if the backend uses a server secret.
The endpoint rejects secret/service-role keys. Restart the bridge and reload the
page after changing settings. Standalone static hosting still uses the public
settings in `index.html` (mirrored byte for byte to
`VisionValidation_Module/camera_manager.html`) and does not consume `.env` at build
time. Never place a service-role key in HTML. Database grants/auth provisioning require separate review;
the checked-in reset schema alone does not establish working dashboard access.

The model bootstrap refuses to overwrite an existing installation. Use
`python -B deploy/provision_models.py --verify` for an existing reviewed bundle.
If remote exports change or disappear, use the hash-matching offline bundle as
described in [maintenance](docs/MAINTENANCE.md); do not silently restage new models.

## Startup

1. Bring up the broker and configured cameras on the reachable LAN.
2. Start one bridge, using the installed interpreter:
   `python -B VisionValidation_Module/camera_service.py --host 127.0.0.1 --port 8008`.
   Use the virtualenv Python selected above. Choose a LAN bind/TLS only after
   reviewing route exposure; the program's default bind is `0.0.0.0`.
3. Open `http://127.0.0.1:8008/dashboard`. Configure device records, then install
   source-bound C1-C3/entry-zone ROIs through the dashboard or the ROI CLI. Keep
   existing calibration when migrating the same camera geometry.
4. Inspect `/health`, `/edge_status` and `/local_rois`. Keep shelves quiet while
   the native coordinator establishes fresh matching paired baselines.

Missing models/calibration/sources are setup issues, not empty inventory. Counting
and action readiness differ. Closing the browser does not stop the coordinator.
Restart discards inventory and requires a fresh baseline. No approval file is needed
to operate; genuine field evidence is required to change the acceptance label.

## Development and integration

- [SYSTEM_DOCUMENTATION.md](SYSTEM_DOCUMENTATION.md): component/data ownership map.
- [Integration](docs/INTEGRATION.md): HTTP and MQTT interfaces, and the read-only RFID Use Case 8 check.
- [Maintenance](docs/MAINTENANCE.md): models, calibration, launchers and recovery.

Regression tests, fixtures and release-audit utilities stay in the maintainers'
development checkout and are not part of the release package.

Do not run `supabase_schema.sql` against data you want to keep. It is a full reset: it drops and
rebuilds the vision tables (`compartments`, `esp32_cameras`, `cctv_cameras`) and the legacy inventory
tables. The database migrations, including those that register the CCTV cameras and allow public
camera reads, are not part of this release. They stay in the maintainers' checkout, pending review;
ask the maintainers before setting up a new database. The RFID dashboard's tables share the same
Supabase project, and this schema never drops them.
The separate `EdgeHardwareRelay` repository is needed for firmware maintenance,
not for importing or running this repository's bridge.

Licensing: the project licence is pending owner approval. Ultralytics YOLO11n-Pose (AGPL-3.0)
attribution and its pending clearance are in the licensing section of the root [README](../README.md).
Other third-party licences are listed in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
