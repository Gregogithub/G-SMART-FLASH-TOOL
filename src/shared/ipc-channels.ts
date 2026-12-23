export const IPC_CHANNELS = {
  // App & Window
  APP_GET_INFO: 'app:get-info',
  APP_SELECT_FILE: 'app:select-file',
  APP_SELECT_DIRECTORY: 'app:select-directory',
  APP_SAVE_FILE: 'app:save-file',
  APP_OPEN_PATH: 'app:open-path',
  APP_OPEN_DEVICE_MANAGER: 'app:open-device-manager',
  APP_CHECK_UPDATES: 'app:check-updates',

  // Devices
  DEVICE_SCAN: 'device:scan',
  DEVICE_GET_HISTORY: 'device:get-history',
  DEVICE_GET_PROFILES: 'device:get-profiles',

  // ADB Toolkit
  ADB_GET_PROPERTIES: 'adb:get-properties',
  ADB_REBOOT: 'adb:reboot',
  ADB_INSTALL_APK: 'adb:install-apk',
  ADB_UNINSTALL_APP: 'adb:uninstall-app',
  ADB_LIST_PACKAGES: 'adb:list-packages',
  ADB_PUSH_FILE: 'adb:push-file',
  ADB_PULL_FILE: 'adb:pull-file',
  ADB_RUN_APPROVED_COMMAND: 'adb:run-approved-command',
  ADB_GET_DIAGNOSTICS: 'adb:get-diagnostics',
  ADB_SIDELOAD: 'adb:sideload',
  ADB_SIDELOAD_PROGRESS: 'adb:sideload-progress',
  ADB_SCREENSHOT: 'adb:screenshot',
  ADB_LOGCAT: 'adb:logcat',
  ADB_BUGREPORT: 'adb:bugreport',
  ADB_BACKUP_USER_DATA: 'adb:backup-user-data',

  // Live Logcat
  LOGCAT_START: 'logcat:start',
  LOGCAT_STOP: 'logcat:stop',
  LOGCAT_LINES: 'logcat:lines',
  LOGCAT_EXIT: 'logcat:exit',
  LOGCAT_SAVE: 'logcat:save',

  // Device File Browser
  FILES_LIST: 'files:list',
  FILES_DELETE: 'files:delete',
  FILES_MKDIR: 'files:mkdir',

  // App Backup / Restore
  APPS_BACKUP: 'apps:backup',
  APPS_RESTORE: 'apps:restore',

  // Wireless ADB
  WIRELESS_PAIR: 'wireless:pair',
  WIRELESS_CONNECT: 'wireless:connect',
  WIRELESS_DISCONNECT: 'wireless:disconnect',
  WIRELESS_TCPIP: 'wireless:tcpip',

  // Fastboot Toolkit
  FASTBOOT_GET_VARS: 'fastboot:get-vars',
  FASTBOOT_GET_PARTITIONS: 'fastboot:get-partitions',
  FASTBOOT_ERASE: 'fastboot:erase',
  FASTBOOT_REBOOT: 'fastboot:reboot',
  FASTBOOT_SLOT_INFO: 'fastboot:slot-info',
  FASTBOOT_SET_ACTIVE_SLOT: 'fastboot:set-active-slot',
  FASTBOOT_PRECHECK: 'fastboot:precheck',
  FASTBOOT_FLASH: 'fastboot:flash',
  FASTBOOT_BATCH_FLASH: 'fastboot:batch-flash',
  FASTBOOT_CANCEL: 'fastboot:cancel',
  FASTBOOT_PROGRESS: 'fastboot:progress',

  // Firmware Manager
  FIRMWARE_LIST: 'firmware:list',
  FIRMWARE_IMPORT: 'firmware:import',
  FIRMWARE_INSPECT: 'firmware:inspect',
  FIRMWARE_DEEP_INSPECT: 'firmware:deep-inspect',
  FIRMWARE_VERIFY_SIDECAR: 'firmware:verify-sidecar',
  FIRMWARE_VERIFY_CHECKSUM: 'firmware:verify-checksum',
  FIRMWARE_CHECK_COMPATIBILITY: 'firmware:check-compatibility',
  FIRMWARE_DELETE: 'firmware:delete',
  FIRMWARE_EXTRACT: 'firmware:extract',

  // Vendor Modules
  VENDOR_INSPECT_SAMSUNG: 'vendor:inspect-samsung',
  VENDOR_INSPECT_MEDIATEK: 'vendor:inspect-mediatek',
  VENDOR_INSPECT_QUALCOMM: 'vendor:inspect-qualcomm',

  // Diagnostics & Recovery
  DIAGNOSTICS_RUN: 'diagnostics:run',
  DIAGNOSTICS_EXPORT: 'diagnostics:export',
  DIAGNOSTICS_HISTORY: 'diagnostics:history',

  // Operations & Logs
  OPERATIONS_LIST: 'operations:list',
  OPERATIONS_CLEAR: 'operations:clear',
  LOGS_LIST: 'logs:list',
  LOGS_CLEAR: 'logs:clear',

  // Quick Servicing (Authorized Debloater & Hardware Self-Test)
  ADB_SET_PACKAGE_STATE: 'adb:set-package-state',
  ADB_LIST_DISABLED_PACKAGES: 'adb:list-disabled-packages',
  ADB_HARDWARE_SELFTEST: 'adb:hardware-selftest',

  // Advanced Engineering Lab
  ADV_INSPECT_IMAGE: 'adv:inspect-image',
  ADV_PERF_SNAPSHOT: 'adv:perf-snapshot',
  ADV_PARTITION_SNAPSHOT: 'adv:partition-snapshot',
  ADV_FORWARD_LIST: 'adv:forward-list',
  ADV_FORWARD_ADD: 'adv:forward-add',
  ADV_FORWARD_REMOVE_ALL: 'adv:forward-remove-all',
  ADV_FASTBOOT_BOOT_IMG: 'adv:fastboot-boot-img',
  ADV_MULTI_DEVICE_ACTION: 'adv:multi-device-action',

  // Service Tickets
  TICKETS_LIST: 'tickets:list',
  TICKETS_CREATE: 'tickets:create',
  TICKETS_UPDATE: 'tickets:update',
  TICKETS_DELETE: 'tickets:delete',
  TICKETS_EXPORT_HTML: 'tickets:export-html',

  // Settings
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',
} as const;
