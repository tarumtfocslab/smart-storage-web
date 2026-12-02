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

Edit `.env` locally. Set the Supabase URL/key and MQTT address. Configure the
dashboard's public Supabase project settings in `index.html` and copy it byte for
byte to `VisionValidation_Module/camera_manager.html`; this static dashboard does
not consume Vercel environment variables or `.env` at build time. Never place a
service-role key in HTML. Database grants/auth provisioning require separate review;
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

- [AGENTS.md](AGENTS.md): safety constraints and contribution rules.
- [SYSTEM_DOCUMENTATION.md](SYSTEM_DOCUMENTATION.md): component/data ownership map.
- [Integration](docs/INTEGRATION.md): HTTP, MQTT and future RFID boundaries.
- [Testing](docs/TESTING.md): isolated checks, skips and physical acceptance.
- [Maintenance](docs/MAINTENANCE.md): models, calibration, launchers and recovery.
- [Transfer manifest](docs/TRANSFER_MANIFEST.md): security/licensing obligations and known results carried into this repository.

Fresh installation, model recovery and mock startup passed. Known regression
results remain **395/398 Python tests passed** (two failures, one error) and
**34/35 Node groups passed**, including five of six SQL groups. See TESTING.md for
the Windows virtualenv process and staged-schema access-contract findings. They
are documented integration limitations; tests and business logic are unchanged.

Do not run `supabase_schema.sql` against data to preserve: it is a full reset.
Historical migrations are individually reviewed inputs, not a bootstrap sequence.
The separate `EdgeHardwareRelay` repository is needed for firmware maintenance,
not for importing or running this repository's bridge. No repository-wide license
or model redistribution permission has been established; resolve these before reuse.
