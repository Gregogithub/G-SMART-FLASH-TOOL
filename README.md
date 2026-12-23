# G-SMART FLASH

**SMART DEVICE SERVICING & RECOVERY**  
Developed and owned by **GREG-SMART IMARA TECHNOLOGIES**

G-SMART FLASH is a professional Windows desktop application for Android device detection, ADB & Fastboot servicing, firmware package inspection and integrity verification, Windows USB driver diagnostics, and guided software recovery.

## Core Capabilities

- **Dashboard & Device Manager**: Real-time ADB & Fastboot device enumeration, multi-device selection, serial number privacy masking, Windows Plug-and-Play USB driver error detection, connected device history, and supported device profiles.
- **ADB Toolkit**: Controlled backend execution of device reboots (System, Recovery, Bootloader), APK installation, user-authorized app listing & uninstallation, PC ↔ Device file transfers, and allowlisted diagnostic commands.
- **Fastboot Toolkit & Flashing Workspace**: Bootloader variable inspection (`getvar all`), reboot controls, and a mandatory 6-step pre-flash verification workflow (device identity, firmware compatibility, checksum integrity, battery/power check, data-loss warning, explicit user confirmation) with live logs and brick-prevention cancellation locks.
- **Firmware Manager**: Supports `.zip`, `.img`, `.tar`, and `.tar.md5` inspection, SHA-256 / MD5 checksum verification (including Samsung embedded `.tar.md5` trailer validation), metadata parsing (`android-info.txt`, OTA metadata, Android image headers), safe extraction, and SQLite library organization.
- **Manufacturer Modules (Samsung, MediaTek, Qualcomm)**: Transparent separation between supported authorized operations (device/chipset detection, USB driver health, firmware inspection, mode guidance, authorized OEM tool handoff) and unsupported proprietary/security-bypass operations.
- **Device Diagnostics & Recovery Centre**: Automated host & device health checks with `.txt` / `.json` report export and structured recovery playbooks.
- **SQLite Local Storage**: Versioned schema migrations storing device history, firmware library, operation audit logs, diagnostic reports, settings, device profiles, and application logs.

## Technology Stack

- **Desktop Runtime**: Electron (Context Isolation ON, Node Integration OFF, Sandbox ON)
- **Frontend**: React 18 + TypeScript + Tailwind CSS + Lucide Icons
- **Backend**: Node.js + TypeScript
- **Database**: SQLite (`sql.js` WebAssembly SQLite 3 with atomic disk persistence)
- **Android Tooling**: Official Android SDK Platform-Tools (`adb.exe`, `fastboot.exe`)
- **Packaging**: Electron Builder (Windows NSIS Installer x64)

## Quick Start

```powershell
# 1. Install dependencies
npm install

# 2. Run unit & integration tests
npm test

# 3. Build renderer & Electron main process
npm run build

# 4. Launch desktop application
npm start

# 5. Build Windows NSIS installer (release/)
npm run dist:win
```

## Documentation

- [Installation & Setup Guide](docs/INSTALLATION.md)
- [User Manual](docs/USER_MANUAL.md)
- [Developer & Architecture Guide](docs/DEVELOPER_GUIDE.md)

---

© 2026 GREG-SMART IMARA TECHNOLOGIES. All rights reserved.
