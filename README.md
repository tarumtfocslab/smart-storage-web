# React + Vite

## Smart Storage components

This repository holds two independent systems:

| Component | Location | Start |
| --- | --- | --- |
| RFID dashboard (React + Vite, Supabase) | repository root | `npm install`, then `npm run dev` (port 5173) |
| Vision Validation (Python bridge + Node worker, local-first) | [`vision/`](vision/README.md) | see [vision/README.md](vision/README.md); run all vision commands **from `vision/`** |

The two systems use separate `.env` files and their own tables, currently in one shared Supabase project (root `.env` for the React app,
`vision/.env` for the bridge). The only link between them is Use Case 8:
- The vision bridge reads RFID tags read-only and checks a compartment's RFID count against its ESP32 count.
- Results stay in the bridge's memory.
- It writes nothing to Supabase.

See [vision/docs/INTEGRATION.md](vision/docs/INTEGRATION.md). Any other RFID-to-vision correlation is still a
pending design decision. See [vision/README.md](vision/README.md) for the vision component's boundaries.

**Switching dashboards.** The sidebar's **RFID Hub / Vision** switch shows the vision bridge's own dashboard
(`/dashboard`) embedded in this app, unchanged. Start the bridge first (from `vision/`,
`--host 127.0.0.1 --port 8008`). The app looks for it at `http://localhost:8008`; set
`VITE_VISION_BRIDGE_URL` in the root `.env` to use another address. Keep using `localhost` for both the app
and the bridge so the vision dashboard keeps its saved browser settings. If the bridge is not running the
Vision view says so, with the start command and a Retry button. Its pages (Inventory, CCTV setup) are served
by the bridge under `/dashboard` and `/dashboard/cctv-configuration`.

## Licensing

**Pending.** The project's own licence has not been chosen yet. Both project owners must approve it,
and until then this repository declares no project-wide licence.

Third-party components keep their own licences and copyright notices, listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

**Ultralytics YOLO11n-Pose: pending licensing clearance.**
- `vision/models/yolo11n-pose.onnx` is an ONNX export of the Ultralytics YOLO11n-Pose model, Copyright
  Ultralytics, licensed under AGPL-3.0 (<https://github.com/ultralytics/ultralytics>).
- It detects wrists for the browser preview and the native pose worker.
- Distributing it, or offering the dashboards to other people over a network, requires either AGPL-3.0
  compliance for the combined work or an Ultralytics Enterprise License.
- Do not publish the repository or serve the dashboards to other users until the owners have cleared
  this.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
