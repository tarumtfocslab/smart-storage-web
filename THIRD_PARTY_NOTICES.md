# Third-party notices

Smart Storage FYP's own licence has not been chosen yet; it is pending approval by both project owners.
The project uses the third-party components below, each under its own licence. Their copyright notices and licence
texts are not changed by this project. Full licence texts are shipped inside each installed package
(`node_modules/<package>/LICENSE`, or the Python package's `*.dist-info` folder) and at the source
links given.

Licences were verified on 2026-12-05 from installed package metadata (npm `package.json`, Python
`importlib.metadata`), the npm registry for CDN-loaded scripts, and the upstream repository for the
pose model. Versions are those installed and pinned in this repository.

## Models

| Component | Where | Licence | Source |
| --- | --- | --- | --- |
| Ultralytics YOLO11n-Pose (ONNX export), Copyright Ultralytics | `vision/models/yolo11n-pose.onnx` (distributed in this repository) | AGPL-3.0 (Ultralytics also offers an Enterprise License). **Distribution pending licensing clearance** by the project owners | <https://github.com/ultralytics/ultralytics> |
| Front and Back Teachable Machine image models | Downloaded during installation into `vision/.runtime/edge-models/`; **not** distributed in this repository | Trained by the project owners with Google Teachable Machine; subject to Teachable Machine's terms | Pinned in `vision/deploy/tm-model-sources.json` and hash-locked in `vision/models/required-models.json` |

## Browser dashboard (loaded at run time from the jsDelivr CDN, not redistributed)

| Package | Version | Licence |
| --- | --- | --- |
| @tensorflow/tfjs | 4.22.0 | Apache-2.0 |
| @teachablemachine/image | 0.8.5 | Apache-2.0 |
| onnxruntime-web | 1.19.0 | MIT |

## RFID dashboard (bundled into the Vite production build)

| Package | Version | Licence | Copyright (from the package LICENSE) |
| --- | --- | --- | --- |
| react, react-dom | 19.3.0 | MIT | Meta Platforms, Inc. and affiliates |
| @supabase/supabase-js | 2.117.3 | MIT | 2020 Supabase |
| bootstrap | 5.3.9 | MIT | 2011-2026 The Bootstrap Authors |
| motion | 14.14.0 | MIT | 2024 Motion B.V. |
| lucide-react | 1.85.0 | ISC | 2026 Lucide Icons and Contributors |
| react-select | 5.10.2 | MIT | 2022 Jed Watson |
| sweetalert2 | 11.26.26 | MIT | 2014 Tristan Edwards & Limon Monte |
| axios (declared dependency) | 1.21.1 | MIT | 2014-present Matt Zabriskie & Collaborators |

Build and lint tools (not distributed): vite 8.3.3, @vitejs/plugin-react 6.1.2, eslint 10.12.0,
@eslint/js 10.0.1, eslint-plugin-react-hooks 7.1.1, eslint-plugin-react-refresh 0.5.7,
globals 17.13.0, @types/react 19.3.0, @types/react-dom 19.3.0: all MIT.

## Vision inference worker (installed with `npm ci`, not redistributed)

| Package | Version | Licence |
| --- | --- | --- |
| @tensorflow/tfjs | 4.22.0 | Apache-2.0 |
| onnxruntime-node | 1.19.2 | MIT |
| @napi-rs/canvas | 0.1.80 | MIT |

## Vision bridge Python packages (installed with pip, not redistributed)

| Package | Version | Licence |
| --- | --- | --- |
| opencv-python | 5.0.0.93 | Apache-2.0 |
| onnxruntime | 1.31.1 | MIT |
| paho-mqtt | 2.1.0 | EPL-2.0 OR BSD-3-Clause |
| PyYAML | 6.0.3 | MIT |
| numpy | 2.5.4 | BSD-3-Clause (bundled parts: 0BSD, MIT, Zlib, CC0-1.0) |
| scikit-image | 0.26.0 | BSD-3-Clause |
| requests | 2.34.2 | Apache-2.0 |
| python-dotenv | 1.2.4 | BSD-3-Clause |
| websockets | 15.0.1 | BSD-3-Clause |

Optional desktop tools (`run_pipeline.py`, `calibrate_roi.py`) can additionally use PyTorch
(BSD-3-Clause) and the Ultralytics package (AGPL-3.0). They are not part of
`requirements.txt` and are not distributed.

## Design attribution

The vision dashboard's rack-monitoring console styling was guided by *unslop* by Damir Sokolovsky
(@heydamir), licensed under CC BY 4.0 (<https://creativecommons.org/licenses/by/4.0/>). The original
attribution comment is preserved in `vision/index.html` and
`vision/VisionValidation_Module/camera_manager.html`.
