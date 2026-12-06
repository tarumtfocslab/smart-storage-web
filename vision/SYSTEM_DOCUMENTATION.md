# Smart Storage system map

Prepared against current source on 2026-12-02. This is the architecture map and
safety contract. Status remains
**NOT_FIELD_ACCEPTED**; software fixtures do not establish hardware acceptance.
Installation: [README](README.md). Interfaces: [INTEGRATION](docs/INTEGRATION.md).
Recovery: [MAINTENANCE](docs/MAINTENANCE.md).

## Components and data flow

```mermaid
flowchart LR
  UI[Static dashboard: Vercel or bridge] <-->|HTTP polling| Bridge[Python bridge :8008]
  UI <-->|Device administration| DB[Supabase: devices and shelf identity]
  Bridge <-->|Device configuration| DB
  CCTV[Three CCTV sources] -->|RTSP frames| Bridge
  Bridge <-->|Capture and receipts over HTTP| ESP[Paired Back/Front ESP32 cameras]
  Bridge <--> MQTT[MQTT broker]
  MQTT <--> ESP
  Bridge --> Native[Native coordinator]
  Native <-->|JSON lines stdio| Worker[Node TFJS / ONNX inference]
  Native -->|Guarded atomic commit| RAM[Current-run RAM inventory]
  Bridge <--> Local[Protected ROI and bounded technical metadata]
```

Vercel does not host the bridge. Firmware/broker, Supabase, static hosting and the
Python/Node host are separate deployment surfaces. RFID has no verified integrated
runtime. The browser configures and monitors; the native service continues with it
closed. Browser predictions and raw worker predictions cannot commit inventory.

## Source ownership

Module names below are under `VisionValidation_Module/backend/src/`.

| Source | Responsibility |
| --- | --- |
| `VisionValidation_Module/camera_service.py` | Threaded HTTP API, persistent CCTV readers, device proxy, startup and private capabilities |
| `autonomous_edge.py` | Native three-CCTV tracking/consensus, shelf scans, event ordering and action coordinator |
| `edge_shadow.py` | Explicit passive inference diagnostics |
| `runtime_inventory.py` | Only live inventory authority: observations/ranges, baseline/version, guarded atomic commits and RAM changes |
| `runtime_validation.py`, `dual_cam_inventory.py` | Evidence/lease validation, pair policy, decoding and all-completions physical proof |
| `shelf_readiness.py`, `periodic_recheck.py` | Readiness/HOLD, recheck/capture scheduling and training reservations |
| `local_operations.py`, `bridge_runtime.py` | Source-bound local ROI, bounded intent/failure metadata, single-instance ownership and technical logs |
| `config_loader.py`, `camera_slots.py`, `shelves.py` | Device configuration/cache and fixed identities |
| `mqtt_client.py`, `reference_validator.py`, `preview_panel.py` | Messaging, capture/reference compatibility and diagnostic previews |
| `model_assets.py` | Manifest/hash-verified staged TM assets and bounded diagnostic-source memory cache |
| `spatial_mapper.py`, `behavior_classifier.py`, `roi_geometry.py` | ROI geometry, wrist dwell and interaction tracking |
| `pose_estimator.py`, `video_processor.py`, `vision_engine.py` | Existing desktop/diagnostic pipeline; preserve imports, tooling and assets |
| `inventory_persistence.py` | Historical compatibility imports/tests; not a current inventory writer |
| `VisionValidation_Module/edge_service/worker.cjs`, `inference.cjs` | Child-process JSON-lines TFJS Front/Back and ONNX pose inference |
| Root `index.html`, mirror `VisionValidation_Module/camera_manager.html` | Byte-identical dashboard; inline ThreeCameraDashboard is the only copy |
| Root `dashboard_pages.js`, `esp32_camera_manager.js`, `vercel.json` | UI routes, six-slot administration and static hosting |

Runtime entry point: `camera_service.py`. `deploy/launch_bridge.py` is the launcher
wrapper; `deploy/run_bridge.py` provides bounded crash backoff. Desktop entry points
remain `backend/run_pipeline.py` and `calibrate_roi.py` (`test_pose.py` is development-only). Their compatibility
imports and model/config assets remain even though production inference uses Node.

## Hardware and inference

`shelves.py` defines RACK_01 shelves C1-C3. `camera_slots.py`, dashboard registries
and SQL seeds mirror six ESP32 identities: CAM1/angle 1 Back and CAM2/angle 2 Front
per shelf. C4-C6 are retired. Configured records do not prove connected hardware.

CCTV_01/02 use legacy role GRID_6_ROI with three shelf regions each and agree on
shelf/time. CCTV_03 SIDE_PRESENCE covers RACK_ENTRY_ZONE and cannot identify a shelf
alone. ROIs bind camera ID, role and actual source/geometry; never guess bindings.

TM independently classifies Front/Back at raw confidence >=80%, using nonmirrored
full-frame 224x224 preprocessing. Pose uses 320x320 letterboxing. Labels and physical
proof are implemented in `dual_cam_inventory.py` and constrained by this map.
Unknown B1 stays unknown: Front_011 + Back_X01 means 2-3; Front_111 + Back_X01 means
3-4. Back_11X omits occluded M2 cross-check. Visibility changes do not prove movement.

Root `models/yolo11n-pose.onnx` supports browser/staging; backend ONNX/PT assets
support fallback/desktop paths. Native models live in ignored `.runtime/edge-models`.
`models/required-models.json` pins the reviewed exact bundle; loading paths and
existing explicit model-update workflow remain compatible.

## Runtime and recovery

1. One bridge loads saved devices, staged models and local ROIs. Missing inputs are
   setup issues in `/edge_status`, never empty shelves.
2. Establish a fresh quiet baseline from two consecutive matching trusted ESP32
   pairs, about two seconds apart, at most three pairs per attempt. Constants in
   `dual_cam_inventory.py` define this policy. Count readiness needs models/quiet;
   actions also need MQTT and all three fresh CCTVs. Counts taken without action
   readiness are automatically redone.
3. Wrist dwell (1.2 seconds) and four-second consensus produce neutral RECHECK
   evidence. A current-run claim/lease and quiet window gate new paired captures.
4. Receipts, freshness, independent confidence, M2 and every feasible supported
   before/after completion must prove exactly one permissible slot change and net
   +/-1 before guarded RAM BORROW/RETURN. No CCTV direction or hidden-slot guess.
5. Two matching trusted reads of an unmatched/overlapping/unprovable visible change
   update count and action baseline as Unattributed change. Visible no-change says
   Nothing changed. Same-shelf events queue; overlap cannot authorise individual
   transactions. Bounded retries and terminal HELD remain enforced.

Only CCTV_01/02 shelf activity restarts the quiet wait. Side presence permits scans
and unchanged checks but atomically defers changed background counts, retaining
baseline/timestamps. Release requires two seconds of fresh uninterrupted side
clearance followed by two new matching pairs. Explicit CCTV pause disables side
presence deferral while automatic counting continues.

Frame failure resets only the affected camera tracker. Gaps up to five seconds
retain counts, original timestamps, votes and event/lease/retry budgets; action-pair
authority across the gap is discarded. All cameras must be fresh with new pairs
before action commit. A change spanning an unverified gap is unattributed. Longer
gaps require fresh scans without resetting budgets or other trackers. Surface
Possible missed movement per camera/shelf until fresh baseline recovery. Startup,
restart and unresolved evidence invalidate old authority; no historical action is
replayed and terminal HELD never becomes accepted.

## Data ownership and database

| Storage | Contents/lifetime |
| --- | --- |
| Bridge RAM | Count/range/slots, baseline/version, leases/receipts, images, latest-five changes; lost on restart |
| Local data directory | Source-bound camera-rois.json, bounded latest-five intent metadata, failures, technical logs/process locks; no durable inventory/image journal |
| Local model bundle | Manifest-bound Front/Back/pose assets, not transaction authority |
| Supabase | esp32_cameras, cctv_cameras; compartments.shelf_id identity only |
| Browser | ROI drafts/settings and diagnostics, no inventory authority |

SMART_STORAGE_INVENTORY_MODE=runtime only. Processor defaults to service;
browser/shadow are explicit read-only diagnostics. Acceptance evidence is optional
for startup and only upgrades the label when fully verified.

`supabase_schema.sql` is a **full reset**: drops/rebuilds Smart Storage tables,
deletes their rows and seeds C1-C3/six fixed ESP32 slots; CCTV credentials are not
seeded. Migrations retain historical dependencies and require individual review.
Deployed grants/RLS cannot be inferred from SQL. Runtime `_supabase_rest` restricts
cloud table access to device administration. No cloud quantity/history writer is active in runtime mode.

## Repository and release boundaries

Essential docs, runtime/launcher/model-management scripts, dependency
manifests/locks, model references/assets and THIRD_PARTY_NOTICES.md are
released (the project licence is pending owner approval). Tests/fixtures, migrations, assistant skills and optional development
utilities stay in the maintainers' checkout. Local secrets,
runtime state, installed dependencies, backups and machine-specific files are
ignored. Shared relative editor settings remain. Historical documentation is
archived outside the checkout; this map replaces old architecture.

Review per-route authentication, bind/TLS/CORS, credential redaction and actual
cloud grants before exposing the bridge. Public inventory writer POSTs stay
blocked. Target-host installation, genuine same-frame parity, hardware actions and
recovery, resource/egress measurements and operator acceptance remain separate
verification work. Repository preparation does not establish field acceptance.
