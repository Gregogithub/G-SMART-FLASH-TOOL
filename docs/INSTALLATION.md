# G-SMART FLASH — Installation & Setup Guide

**GREG-SMART IMARA TECHNOLOGIES**

## System Requirements

- **Operating System**: Windows 10 (64-bit) or Windows 11 (64-bit)
- **Memory**: 4 GB RAM minimum (8 GB recommended for large firmware archives)
- **Storage**: 500 MB for the application + sufficient disk space for firmware packages
- **USB**: Data-capable USB cable connected directly to a PC USB port

## Installing from Windows Installer

1. Run `G-SMART FLASH-1.0.0-Setup-x64.exe` from the `release/` folder.
2. Choose your installation directory and desktop shortcut preferences.
3. Launch **G-SMART FLASH** from the Start Menu or Desktop shortcut.

## Configuring Android SDK Platform-Tools (ADB & Fastboot)

G-SMART FLASH automatically checks the following locations for `adb.exe` and `fastboot.exe`:

1. Custom paths configured in **Settings → ADB & Fastboot Executables**.
2. `%ANDROID_HOME%\platform-tools`
3. `%LOCALAPPDATA%\Android\Sdk\platform-tools`
4. `C:\platform-tools`, `C:\Android\platform-tools`, `C:\Program Files\Android\platform-tools`
5. System `PATH`

If Platform-Tools are not yet installed:
1. Download the official **Android SDK Platform-Tools for Windows** from Google (`developer.android.com/tools/releases/platform-tools`).
2. Extract to `C:\platform-tools`.
3. Click **Refresh Devices** in G-SMART FLASH (or select `adb.exe` and `fastboot.exe` in **Settings**).

## Installing Windows Mobile USB Drivers

- **Google / Generic Android & Fastboot**: Install the official Google USB Driver.
- **Samsung**: Install the official Samsung Android USB Driver for Windows.
- **Qualcomm**: Install the official OEM Qualcomm HS-USB Driver package.
- **MediaTek**: Install the official signed MediaTek USB VCOM / CDC Driver.

Use **Device Manager** or **Device Diagnostics** inside G-SMART FLASH to verify whether Windows reports any driver errors (e.g., Code 28).

## Building from Source (Developers)

```powershell
# Install packages
npm install

# Generate Windows .ico and .png brand icons
node scripts/generate-icons.js

# Type-check & run tests
npm run typecheck
npm test

# Build & launch
npm run build
npm start

# Package Windows NSIS installer
npm run dist:win
```
