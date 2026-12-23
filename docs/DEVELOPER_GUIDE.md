# G-SMART FLASH — Developer & Architecture Guide

**GREG-SMART IMARA TECHNOLOGIES**

## Architecture Overview

G-SMART FLASH uses a strict multi-process Electron architecture with clear separation of concerns:

```
src/
├── shared/
│   ├── types.ts              # Shared TypeScript domain contracts
│   └── ipc-channels.ts       # Typed IPC channel registry
├── preload/
│   └── index.ts              # Context-isolated window.gsmart bridge
├── main/
│   ├── index.ts              # Electron main process & secure BrowserWindow
│   ├── security.ts           # Allowlists, serial masking, path/arg validation
│   ├── database.ts           # SQLite (sql.js) migrations & repositories
│   ├── ipc-handlers.ts       # Validated IPC controller
│   └── services/
│       ├── tool-resolver.ts      # Auto-detection of adb.exe / fastboot.exe
│       ├── adb-service.ts        # Controlled ADB execution (shell: false)
│       ├── fastboot-service.ts   # Controlled Fastboot & streaming flasher
│       ├── usb-driver-service.ts # Windows PnP USB & driver diagnostics
│       ├── firmware-service.ts   # ZIP/IMG/TAR/TAR.MD5 parser & SHA-256/MD5
│       ├── diagnostics-service.ts# Host & device diagnostic runner
│       └── vendor-service.ts     # Samsung / MediaTek / Qualcomm inspection
└── renderer/
    ├── App.tsx               # Main application shell & state
    ├── components/           # BrandLogo, Sidebar, TopBar, SplashScreen, Dialogs
    └── views/                # 14 modular servicing views
```

## Security Model

1. **Electron BrowserWindow Hardening** (`src/main/index.ts`):
   - `contextIsolation: true`
   - `nodeIntegration: false`
   - `sandbox: true`
   - `webSecurity: true`
   - External navigation and `window.open` are denied.
   - Strict Content Security Policy in `index.html`.
2. **Command Execution Safety** (`src/main/security.ts`, `adb-service.ts`, `fastboot-service.ts`):
   - All external binaries run via `execFile` / `spawn` with `shell: false`.
   - No arbitrary shell commands can be sent from the renderer.
   - ADB commands are restricted to `APPROVED_ADB_COMMANDS`.
   - Fastboot partitions are restricted to `ALLOWED_FLASH_PARTITIONS`.
   - Archive extraction validates resolved output paths against Zip-Slip traversal.
3. **Privacy**:
   - Serial numbers are masked in logs, operation history, and UI by default.
   - No device credentials or authentication secrets are ever stored.

## SQLite Database Schema (`src/main/database.ts`)

Stored at `%APPDATA%/g-smart-flash/g-smart-flash.sqlite` with atomic write-and-rename persistence and versioned `schema_migrations`:
- `device_history`
- `firmware_library`
- `operation_history`
- `diagnostic_reports`
- `app_settings`
- `device_profiles`
- `app_logs`

## Testing & Verification

- Unit & integration tests live in `tests/security-and-firmware.test.ts` and run via Vitest (`npm test`).
- Physical hardware features (ADB flashing, Fastboot partition writes, OEM Download Mode) must be verified on compatible physical hardware before claiming hardware-specific compatibility.
