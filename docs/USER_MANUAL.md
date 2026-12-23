# G-SMART FLASH — User Manual

**SMART DEVICE SERVICING & RECOVERY**  
**GREG-SMART IMARA TECHNOLOGIES**

## 1. Dashboard
The Dashboard provides a real-time summary of:
- Connected device status badge (**Connected**, **Disconnected**, **Detecting device**, **Unsupported device**, **Driver issue**).
- Active device telemetry: Manufacturer, Model, Codename, Masked/Visible Serial Number, Android Version, Build Number, Chipset Platform, Battery Level, and Bootloader Status.
- Platform Tools status (ADB & Fastboot readiness), Firmware Library count, and Recent Activities.

Use the **Serials Masked / Visible** button in the top bar to protect device serial numbers when sharing screens or recording sessions.

## 2. Device Manager
- View all currently connected ADB and Fastboot devices and switch the active device using the top bar selector or by clicking a device card.
- Inspect **Windows USB & Mobile Driver Status** to catch missing drivers or error codes immediately.
- Review **Connected Device History** and **Supported Device Profiles**.

## 3. ADB Toolkit
Requires an authorized Android device with **USB Debugging** enabled.
- **Power & Reboot Controls**: Reboot normally, into Recovery, or into Bootloader.
- **Approved ADB Commands**: Run safe, pre-validated diagnostic commands (`getprop`, `dumpsys battery`, `df -h`, `logcat`, etc.).
- **File Transfer**: Push files from PC to Android or pull files from Android to PC.
- **Application Manager**: Install `.apk` files or uninstall user-installed third-party packages (with confirmation).

## 4. Fastboot Toolkit
Requires a compatible device connected in **Fastboot** mode.
- Query bootloader variables (`fastboot getvar all`) to inspect product code, bootloader version, active A/B slot, and unlock status.
- Reboot to System, Bootloader, or Recovery.
- **Note**: G-SMART FLASH never bypasses locked bootloaders or Android Verified Boot.

## 5. Flashing Workspace
Before any partition is flashed, G-SMART FLASH enforces a 6-step safety protocol:
1. Verify Device Identity & Fastboot Mode.
2. Verify Firmware Compatibility against the connected device.
3. Verify Firmware Integrity (SHA-256 / MD5 checksum).
4. Check Battery & Power readiness.
5. Acknowledge the Data-Loss & Bricking Warning.
6. Confirm the operation in the final confirmation dialog.

During the **Sending** stage, cancellation is available. Once **Writing Partition** begins, cancellation is disabled to prevent bricking the device.

## 6. Firmware Manager
- Import `.zip`, `.img`, `.tar`, or `.tar.md5` files.
- Inspect internal package entries, detected partition hints, SHA-256 & MD5 hashes, and extracted metadata (`android-info.txt`, OTA metadata, image headers).
- Verify checksums (with optional expected hash comparison) and run **Check Device Compatibility** before flashing.
- Extract ZIP/TAR archives safely to a chosen directory.

## 7. Samsung, MediaTek & Qualcomm Services
Each vendor module clearly separates:
- **Supported Operations**: Detection, driver diagnostics, firmware inspection, mode guidance, and optional launch of your configured authorized OEM servicing executable.
- **Unsupported Operations**: Security bypasses, BootROM exploits, FRP/Knox bypasses, or unauthorized low-level flashing are strictly excluded.

## 8. Device Diagnostics & Recovery Centre
- **Device Diagnostics**: Runs automated checks across ADB, Fastboot, USB drivers, battery, storage, build properties, and logcat. Export reports in `.txt` or `.json` format.
- **Recovery Centre**: Step-by-step troubleshooting guides for boot-logo hangs, bootloops, Recovery Mode, ADB/Fastboot connectivity, firmware mismatch prevention, stock restoration, and driver repair.

## 9. Operation History, Settings & About
- **Operation History**: Inspect every recorded servicing operation and application log entry stored in SQLite.
- **Settings**: Configure custom `adb.exe`/`fastboot.exe` paths, firmware/backup directories, theme, serial masking, and authorized OEM tool paths.
