# Maintenance and recovery

Startup and installation belong in [README](../README.md); interfaces in
[INTEGRATION](INTEGRATION.md). Preserve `.env`, installed source-bound ROIs, active
model bundles and any maintenance metadata. These are local inputs, not disposable
cache. Never restore old inventory or authority from a backup.

The release package omits regression tests and optional development utilities named
below (`install_bridge_task.ps1`, `smart-storage-bridge.service`,
`prepare_replacement_firmware.py`, `audit_secrets.py`, `measure_monitoring_egress.py`,
`backend/test_pose.py`); they remain in the maintainers' development checkout.

### Known Windows test-environment failures

Three regression tests fail when Python runs from a Windows virtual environment. They were
confirmed on 2026-12-05, with the bridge both running and stopped; the results were the same.

| Test | Error |
| --- | --- |
| `test_bridge_runtime.RuntimeTests.test_second_process_denied_and_crash_releases_lock` | The final lock attempt raises `RuntimeError: Another bridge instance owns this deployment` |
| `test_bridge_launcher.PowerShellTests.test_a_single_running_bridge_counts_as_one` | The launcher's process search finds 2 processes where the test expects 1 |
| `test_bridge_launcher.PowerShellTests.test_recorded_process_matches_pid_and_creation_time` | The recorded PID differs from the PID the test launched |

**Cause.** A venv `python.exe` is a small launcher that starts the real interpreter as a child
process with a different PID. The tests assume a single PID:
- **Lock test:** the test kills the launcher and retries the lock at once. The interpreter exits
  about 6 ms later, and only then releases its lock.
- **Launcher tests:** the launcher process and the interpreter both match the bridge search,
  but the test expects only the PID it launched.

The two launcher tests pass when run with the base interpreter. These failures are not runtime
bugs:
- On the live bridge, a second instance is refused.
- The lock is released immediately after a forced kill.
- The launcher identifies the interpreter from its process record, accepts the launcher's
  direct child (`Test-StartedBridge`), and stops the whole process tree.

## Exact model provisioning

`models/required-models.json` pins the existing active Front, Back and pose bytes,
source references and SHA-256 hashes. `deploy/provision_models.py` downloads only
those TM exports and copies the tracked root ONNX; every file must match the lock.
It installs the worker-compatible manifest/layout into `.runtime/edge-models` and
refuses an existing destination. `--verify` is read-only.

Before migrating, securely retain an offline directory containing `manifest.json`,
`Front/`, `Back/` and `yolo11n-pose.onnx` from the verified bundle. To recover into
a new empty destination:

```text
python -B deploy/provision_models.py --bundle /path/to/reviewed-bundle
python -B deploy/provision_models.py --verify
```

The offline files are checked against the tracked lock, not trusted because they
contain their own manifest. If a remote export changes/disappears, stop and obtain
the matching offline copy. Do not regenerate the lock merely to accept new bytes.
Keep previous active installations until a replacement has been separately verified.
An existing installation that differs from the lock needs review; it is never overwritten.

TM weights stay untracked: they are downloaded from the pinned sources and verified.
The tracked `models/yolo11n-pose.onnx` is Ultralytics YOLO11n-Pose under AGPL-3.0. Its
distribution is pending licensing clearance; the project's own licence is not yet chosen
(see the root README and THIRD_PARTY_NOTICES.md). The root and
backend ONNX copies have distinct loading paths; preserve both. Model availability
remains a release dependency even when hashes pass.

The existing dashboard **Get latest TM models** workflow uses
`deploy/update_tm_models.py`, `edge_service/stage_models.cjs` and
`deploy/tm-model-sources.json`. This is an explicit update workflow, different from
reproducing the pinned version. It prepares/checks before installation, keeps the
installed pose model and one undo backup, and requires the bridge stopped for its
swap. Do not run it during repository preparation. After a separately authorised
model update, review new labels/hashes/parity and update the reviewed lock deliberately.

## Host operation

Use one owner: manual bridge, `deploy/run_bridge.py` bounded supervisor, a Windows
scheduled task, or `deploy/smart-storage-bridge.service`. Do not combine independent
restart mechanisms. The Linux service's `/opt` and `/etc` paths are installation
templates; configure its account, environment file and interpreter on the target host.

Windows protocol launcher installation (optional, performs registry changes):

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\deploy\install_bridge_launcher.ps1 -PythonExecutable (Resolve-Path .venv\Scripts\python.exe).Path
```

`smartstorage://start`, `restart`, `update-models` operate on the browser's Windows
host, not Vercel or a remote bridge. Restart/update use local confirmation. Reinstall
after moving the checkout. The launcher uses process IDs plus creation times and
waits for a new bridge run ID; startup failures are redacted and bounded locally.
`install_bridge_task.ps1` installs a disabled task; configure its account/secrets
before enabling. Installation and service changes were not performed in preparation.

## Calibration, holds and replacement

Use source-bound dashboard calibration or `deploy/local_roi.py`:

```text
python -B deploy/local_roi.py export --file .runtime/roi-transfer.json
python -B deploy/local_roi.py import --file .runtime/roi-transfer.json
python -B deploy/local_roi.py recover
```

The recovery command validates `.previous` before replacement. Restart/rebaseline
after approved calibration changes. Do not copy ROI coordinates onto different
cameras or source geometry; HTTP 409 indicates missing/invalid installed ROI.

Retry scan schedules native work; it never accepts a browser-supplied count.
Keep the rack quiet for fresh baselines after restart/outage/HOLD. Latest-five RAM
changes are lost on restart; local intent metadata cannot restore inventory.

Wired replacement/OTA dashboard jobs and their recovery routes were removed in the
existing source. `legacy_maintenance_holds` still reads leftover
`replacement-maintenance.json` fail-closed. Never delete it to bypass a hold.
Recovery requires separately reviewed legacy tooling/hardware procedure; the archived
historical guide is not a claim that removed routes exist. Preserve
`prepare_replacement_firmware.py` for explicitly requested firmware maintenance in
the separate sibling repo; do not run or flash it as part of this cleanup.

## Optional tools and dependencies

The bridge's core Python manifest remains `backend/requirements.txt`; the adjacent
`constraints-runtime.txt` pins the dependency closure verified by fresh installation
on Windows x64/Python 3.14.8. Its package metadata needs Python >=3.12, excluding
3.14.1 through NetworkX. Tested Node/npm versions are 24.21.0/11.19.0; Node >=18 is
the declared worker API floor, not proof of every version's compatibility. It does
not include the optional Supabase SDK: `config_loader.py` has a REST fallback.
Desktop `run_pipeline.py`/`test_pose.py` use Torch, Ultralytics, the PT model and a GUI;
install compatible `torch`, `torchvision`, `ultralytics` separately only when needed.
Resource measurement optionally needs `psutil`. These optional packages are not a
portable locked environment and require target-host validation. Do not remove the
desktop modules/assets merely because native production inference uses ONNX/TFJS.

## Security and publishing

`deploy/audit_secrets.py` scans ignored files and every local Git blob, including
unreachable blobs. Reports contain rule/location only in ignored `.runtime/`.
Review findings locally: fixtures, placeholders and public keys cause candidates.
The scan is heuristic and does not prove credentials invalid or absent.

The ignored local `.env` contains a privileged provider-key candidate and remains
private and unchanged. Historical `.env`, credential-bearing SQL and firmware
credential candidates were found in Git objects. Current SQL fixtures use explicit
synthetic credentials and reserved example addresses. Redaction/transport tests
intentionally retain obvious dummy credential strings to test their handling.
Keep historical remediation separate: identify owners, rotate/revoke any real
camera or privileged credentials, and review Supabase grants. Public project keys
are not service-role secrets. Cleanup does not remove historical values; any history
rewrite or publication requires explicit approval. No database permissions are changed.

Superseded documents and the unused root npm lock were archived outside the original
source checkout (not part of this repository); historical backups may contain
secrets and must remain private. No runtime inventory, calibration or models were moved.

Reachable Git history still contains a camera credential from an early commit; rotate
camera passwords before publishing, since removing files does not change history.
The project licence is pending owner approval; third-party licences and the YOLO
attribution are in the root README and THIRD_PARTY_NOTICES.md.
