import fs from 'fs';
import path from 'path';
import initSqlJs, { Database as SqlJsDatabase } from 'sql.js';
import type {
  AppLogEntry,
  AppSettings,
  DeviceHistoryRecord,
  DeviceProfile,
  DiagnosticReport,
  FirmwarePackage,
  OperationRecord,
  ServiceTicket,
} from '../shared/types';

const DEFAULT_DEVICE_PROFILES: Omit<DeviceProfile, 'id'>[] = [
  {
    manufacturer: 'Google',
    model: 'Pixel Series (6 / 7 / 8 / 9)',
    codename: 'pixel',
    chipset: 'Tensor',
    supportsFastboot: true,
    servicingMethod: 'Official ADB & Fastboot (Google Factory Images)',
    notes: 'Requires OEM Unlocking enabled by device owner for unlocked fastboot flashing.',
  },
  {
    manufacturer: 'Samsung',
    model: 'Galaxy S / A / M / Tab Series',
    codename: 'samsung-galaxy',
    chipset: 'Exynos',
    supportsFastboot: false,
    servicingMethod: 'Samsung Authorized Download Mode / Smart Switch / Odin Workflow',
    notes: 'Samsung retail devices use Download Mode (TAR.MD5) rather than standard Android Fastboot.',
  },
  {
    manufacturer: 'Xiaomi',
    model: 'Xiaomi / Redmi / POCO Series',
    codename: 'xiaomi',
    chipset: 'Qualcomm',
    supportsFastboot: true,
    servicingMethod: 'ADB, Fastboot (Unlocked Bootloader), or Official Mi Flash Tool',
    notes: 'Bootloader unlock requires official Xiaomi account authorization.',
  },
  {
    manufacturer: 'OnePlus',
    model: 'OnePlus Series',
    codename: 'oneplus',
    chipset: 'Qualcomm',
    supportsFastboot: true,
    servicingMethod: 'ADB & Fastboot / Official OxygenOS Recovery',
    notes: 'Supports standard fastboot partition flashing when bootloader is legitimately unlocked.',
  },
  {
    manufacturer: 'Motorola',
    model: 'Moto G / Edge / Razr Series',
    codename: 'motorola',
    chipset: 'Qualcomm',
    supportsFastboot: true,
    servicingMethod: 'ADB, Fastboot & Motorola Rescue and Smart Assistant (RSA)',
    notes: 'Supports standard fastboot commands and official Motorola RSA recovery.',
  },
  {
    manufacturer: 'Nothing',
    model: 'Nothing Phone (1 / 2 / 2a)',
    codename: 'nothing',
    chipset: 'Qualcomm',
    supportsFastboot: true,
    servicingMethod: 'Standard ADB & Fastboot',
    notes: 'Standard A/B partition fastboot support for unlocked devices.',
  },
  {
    manufacturer: 'Transsion',
    model: 'Tecno / Infinix / itel Series',
    codename: 'transsion-mtk',
    chipset: 'MediaTek',
    supportsFastboot: true,
    servicingMethod: 'ADB Diagnostics & Manufacturer-Authorized MediaTek Servicing',
    notes: 'Low-level MediaTek firmware flashing requires official signed firmware and authorized tools.',
  },
  {
    manufacturer: 'HMD / Nokia',
    model: 'Nokia Android One Series',
    codename: 'nokia',
    chipset: 'Qualcomm',
    supportsFastboot: true,
    servicingMethod: 'ADB Sideload OTA & Authorized Recovery',
    notes: 'Most retail Nokia models ship with locked bootloaders; use official OTA/recovery workflows.',
  },
];

export class AppDatabase {
  private db: SqlJsDatabase | null = null;
  private dbPath: string;
  private defaultFirmwareDir: string;
  private defaultBackupDir: string;

  constructor(userDataDir: string) {
    this.dbPath = path.join(userDataDir, 'g-smart-flash.sqlite');
    this.defaultFirmwareDir = path.join(userDataDir, 'firmware-library');
    this.defaultBackupDir = path.join(userDataDir, 'backups');
  }

  async init(): Promise<void> {
    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    fs.mkdirSync(this.defaultFirmwareDir, { recursive: true });
    fs.mkdirSync(this.defaultBackupDir, { recursive: true });

    const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath || '';
    const wasmCandidates = [
      path.join(resourcesPath, 'app.asar.unpacked', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
      path.join(__dirname, '..', '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
      path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    ];
    const wasmPath = wasmCandidates.find((p) => p && fs.existsSync(p));

    const SQL = await initSqlJs({
      locateFile: (file: string) => (wasmPath ? wasmPath : file),
    });

    if (fs.existsSync(this.dbPath)) {
      const fileBuffer = fs.readFileSync(this.dbPath);
      this.db = new SQL.Database(fileBuffer);
    } else {
      this.db = new SQL.Database();
    }

    this.runMigrations();
    this.persist();
  }

  private ensureDb(): SqlJsDatabase {
    if (!this.db) {
      throw new Error('Database has not been initialized');
    }
    return this.db;
  }

  private persist(): void {
    const db = this.ensureDb();
    const data = db.export();
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, this.dbPath);
  }

  private runMigrations(): void {
    const db = this.ensureDb();
    db.run(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);

    const applied = new Set<number>();
    const res = db.exec('SELECT version FROM schema_migrations');
    if (res[0]) {
      for (const row of res[0].values) {
        applied.add(Number(row[0]));
      }
    }

    if (!applied.has(1)) {
      db.run(`
        CREATE TABLE IF NOT EXISTS device_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          serial TEXT NOT NULL UNIQUE,
          manufacturer TEXT NOT NULL DEFAULT 'Unknown',
          model TEXT NOT NULL DEFAULT 'Unknown',
          android_version TEXT NOT NULL DEFAULT 'Unknown',
          build_number TEXT NOT NULL DEFAULT 'Unknown',
          last_mode TEXT NOT NULL DEFAULT 'unknown',
          first_seen_at TEXT NOT NULL,
          last_seen_at TEXT NOT NULL,
          connection_count INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS firmware_library (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          file_path TEXT NOT NULL UNIQUE,
          file_size INTEGER NOT NULL,
          format TEXT NOT NULL,
          sha256 TEXT NOT NULL,
          md5 TEXT,
          checksum_verified INTEGER NOT NULL DEFAULT 0,
          manufacturer TEXT NOT NULL DEFAULT 'Unknown',
          target_model TEXT NOT NULL DEFAULT 'Unknown',
          firmware_version TEXT NOT NULL DEFAULT 'Unknown',
          android_version TEXT NOT NULL DEFAULT 'Unknown',
          partitions_json TEXT NOT NULL DEFAULT '[]',
          entries_json TEXT NOT NULL DEFAULT '[]',
          warnings_json TEXT NOT NULL DEFAULT '[]',
          notes TEXT NOT NULL DEFAULT '',
          imported_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS operation_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          timestamp TEXT NOT NULL,
          operation_type TEXT NOT NULL,
          category TEXT NOT NULL,
          device_serial TEXT,
          device_model TEXT,
          status TEXT NOT NULL,
          summary TEXT NOT NULL,
          details TEXT NOT NULL DEFAULT '',
          duration_ms INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS diagnostic_reports (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          generated_at TEXT NOT NULL,
          app_version TEXT NOT NULL,
          device_serial TEXT,
          device_model TEXT,
          overall_status TEXT NOT NULL,
          report_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS device_profiles (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          manufacturer TEXT NOT NULL,
          model TEXT NOT NULL,
          codename TEXT NOT NULL,
          chipset TEXT NOT NULL,
          supports_fastboot INTEGER NOT NULL DEFAULT 0,
          servicing_method TEXT NOT NULL,
          notes TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS app_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          timestamp TEXT NOT NULL,
          level TEXT NOT NULL,
          source TEXT NOT NULL,
          message TEXT NOT NULL
        );
      `);

      const stmt = db.prepare(`
        INSERT INTO device_profiles (manufacturer, model, codename, chipset, supports_fastboot, servicing_method, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const p of DEFAULT_DEVICE_PROFILES) {
        stmt.run([
          p.manufacturer,
          p.model,
          p.codename,
          p.chipset,
          p.supportsFastboot ? 1 : 0,
          p.servicingMethod,
          p.notes,
        ]);
      }
      stmt.free();

      db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?)', [
        new Date().toISOString(),
      ]);
    }

    if (!applied.has(2)) {
      db.run(`
        CREATE TABLE IF NOT EXISTS service_tickets (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ticket_number TEXT NOT NULL UNIQUE,
          customer_name TEXT NOT NULL,
          customer_contact TEXT NOT NULL DEFAULT '',
          device_serial TEXT NOT NULL DEFAULT '',
          device_model TEXT NOT NULL DEFAULT '',
          reported_issue TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'intake',
          technician_notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (2, ?)', [
        new Date().toISOString(),
      ]);
    }
  }

  getDefaultSettings(): AppSettings {
    return {
      theme: 'dark',
      firmwareDirectory: this.defaultFirmwareDir,
      adbPath: '',
      fastbootPath: '',
      autoRefreshIntervalMs: 5000,
      maskSerialNumbers: true,
      logRetentionDays: 30,
      backupBeforeFlashPrompt: true,
      backupDirectory: this.defaultBackupDir,
      checkUpdatesOnStartup: false,
      samsungOdinToolPath: '',
      mtkAuthorizedToolPath: '',
      qualcommAuthorizedToolPath: '',
    };
  }

  getSettings(): AppSettings {
    const db = this.ensureDb();
    const defaults = this.getDefaultSettings();
    const res = db.exec('SELECT key, value_json FROM app_settings');
    if (!res[0]) return defaults;

    const merged: Record<string, unknown> = { ...defaults };
    for (const row of res[0].values) {
      const key = String(row[0]);
      try {
        merged[key] = JSON.parse(String(row[1]));
      } catch {
        // ignore corrupted key
      }
    }
    return merged as unknown as AppSettings;
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    const db = this.ensureDb();
    const current = this.getSettings();
    const updated = { ...current, ...partial };
    const stmt = db.prepare('INSERT OR REPLACE INTO app_settings (key, value_json) VALUES (?, ?)');
    for (const [k, v] of Object.entries(updated)) {
      stmt.run([k, JSON.stringify(v)]);
    }
    stmt.free();
    this.persist();
    return updated;
  }

  upsertDeviceHistory(device: {
    serial: string;
    manufacturer: string;
    model: string;
    androidVersion: string;
    buildNumber: string;
    mode: string;
  }): void {
    const db = this.ensureDb();
    const now = new Date().toISOString();
    const existing = db.exec('SELECT id, connection_count FROM device_history WHERE serial = ?', [
      device.serial,
    ]);
    if (existing[0] && existing[0].values.length > 0) {
      const count = Number(existing[0].values[0][1]) + 1;
      db.run(
        `UPDATE device_history
         SET manufacturer = ?, model = ?, android_version = ?, build_number = ?, last_mode = ?, last_seen_at = ?, connection_count = ?
         WHERE serial = ?`,
        [
          device.manufacturer,
          device.model,
          device.androidVersion,
          device.buildNumber,
          device.mode,
          now,
          count,
          device.serial,
        ]
      );
    } else {
      db.run(
        `INSERT INTO device_history (serial, manufacturer, model, android_version, build_number, last_mode, first_seen_at, last_seen_at, connection_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          device.serial,
          device.manufacturer,
          device.model,
          device.androidVersion,
          device.buildNumber,
          device.mode,
          now,
          now,
        ]
      );
    }
    this.persist();
  }

  getDeviceHistory(): DeviceHistoryRecord[] {
    const db = this.ensureDb();
    const res = db.exec(
      `SELECT id, serial, manufacturer, model, android_version, build_number, last_mode, first_seen_at, last_seen_at, connection_count
       FROM device_history ORDER BY last_seen_at DESC LIMIT 100`
    );
    if (!res[0]) return [];
    return res[0].values.map((r) => ({
      id: Number(r[0]),
      serial: String(r[1]),
      manufacturer: String(r[2]),
      model: String(r[3]),
      androidVersion: String(r[4]),
      buildNumber: String(r[5]),
      lastMode: String(r[6]),
      firstSeenAt: String(r[7]),
      lastSeenAt: String(r[8]),
      connectionCount: Number(r[9]),
    }));
  }

  getDeviceProfiles(): DeviceProfile[] {
    const db = this.ensureDb();
    const res = db.exec(
      `SELECT id, manufacturer, model, codename, chipset, supports_fastboot, servicing_method, notes
       FROM device_profiles ORDER BY manufacturer ASC`
    );
    if (!res[0]) return [];
    return res[0].values.map((r) => ({
      id: Number(r[0]),
      manufacturer: String(r[1]),
      model: String(r[2]),
      codename: String(r[3]),
      chipset: String(r[4]) as DeviceProfile['chipset'],
      supportsFastboot: Number(r[5]) === 1,
      servicingMethod: String(r[6]),
      notes: String(r[7]),
    }));
  }

  saveFirmware(fw: Omit<FirmwarePackage, 'id'>): FirmwarePackage {
    const db = this.ensureDb();
    db.run(
      `INSERT OR REPLACE INTO firmware_library
       (name, file_path, file_size, format, sha256, md5, checksum_verified, manufacturer, target_model, firmware_version, android_version, partitions_json, entries_json, warnings_json, notes, imported_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        fw.name,
        fw.filePath,
        fw.fileSize,
        fw.format,
        fw.sha256,
        fw.md5,
        fw.checksumVerified ? 1 : 0,
        fw.manufacturer,
        fw.targetModel,
        fw.firmwareVersion,
        fw.androidVersion,
        JSON.stringify(fw.partitions),
        JSON.stringify(fw.entries),
        JSON.stringify(fw.warnings),
        fw.notes,
        fw.importedAt,
      ]
    );
    this.persist();
    const res = db.exec('SELECT id FROM firmware_library WHERE file_path = ?', [fw.filePath]);
    const id = res[0] && res[0].values[0] ? Number(res[0].values[0][0]) : 0;
    return { ...fw, id };
  }

  listFirmware(): FirmwarePackage[] {
    const db = this.ensureDb();
    const res = db.exec(
      `SELECT id, name, file_path, file_size, format, sha256, md5, checksum_verified, manufacturer, target_model, firmware_version, android_version, partitions_json, entries_json, warnings_json, notes, imported_at
       FROM firmware_library ORDER BY imported_at DESC`
    );
    if (!res[0]) return [];
    return res[0].values.map((r) => this.mapFirmwareRow(r));
  }

  getFirmwareById(id: number): FirmwarePackage | null {
    const db = this.ensureDb();
    const res = db.exec(
      `SELECT id, name, file_path, file_size, format, sha256, md5, checksum_verified, manufacturer, target_model, firmware_version, android_version, partitions_json, entries_json, warnings_json, notes, imported_at
       FROM firmware_library WHERE id = ?`,
      [id]
    );
    if (!res[0] || !res[0].values[0]) return null;
    return this.mapFirmwareRow(res[0].values[0]);
  }

  updateFirmwareChecksum(id: number, verified: boolean): void {
    const db = this.ensureDb();
    db.run('UPDATE firmware_library SET checksum_verified = ? WHERE id = ?', [verified ? 1 : 0, id]);
    this.persist();
  }

  deleteFirmware(id: number): void {
    const db = this.ensureDb();
    db.run('DELETE FROM firmware_library WHERE id = ?', [id]);
    this.persist();
  }

  private mapFirmwareRow(r: unknown[]): FirmwarePackage {
    return {
      id: Number(r[0]),
      name: String(r[1]),
      filePath: String(r[2]),
      fileSize: Number(r[3]),
      format: String(r[4]) as FirmwarePackage['format'],
      sha256: String(r[5]),
      md5: r[6] ? String(r[6]) : null,
      checksumVerified: Number(r[7]) === 1,
      manufacturer: String(r[8]),
      targetModel: String(r[9]),
      firmwareVersion: String(r[10]),
      androidVersion: String(r[11]),
      partitions: JSON.parse(String(r[12] || '[]')),
      entries: JSON.parse(String(r[13] || '[]')),
      warnings: JSON.parse(String(r[14] || '[]')),
      notes: String(r[15] || ''),
      importedAt: String(r[16]),
    };
  }

  recordOperation(op: Omit<OperationRecord, 'id'>): OperationRecord {
    const db = this.ensureDb();
    db.run(
      `INSERT INTO operation_history (timestamp, operation_type, category, device_serial, device_model, status, summary, details, duration_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        op.timestamp,
        op.operationType,
        op.category,
        op.deviceSerial,
        op.deviceModel,
        op.status,
        op.summary,
        op.details,
        op.durationMs,
      ]
    );
    const idRes = db.exec('SELECT last_insert_rowid()');
    const id = idRes[0] ? Number(idRes[0].values[0][0]) : 0;
    this.persist();
    return { ...op, id };
  }

  updateOperation(
    id: number,
    update: Partial<Pick<OperationRecord, 'status' | 'summary' | 'details' | 'durationMs'>>
  ): void {
    const db = this.ensureDb();
    const fields: string[] = [];
    const values: unknown[] = [];
    if (update.status !== undefined) {
      fields.push('status = ?');
      values.push(update.status);
    }
    if (update.summary !== undefined) {
      fields.push('summary = ?');
      values.push(update.summary);
    }
    if (update.details !== undefined) {
      fields.push('details = ?');
      values.push(update.details);
    }
    if (update.durationMs !== undefined) {
      fields.push('duration_ms = ?');
      values.push(update.durationMs);
    }
    if (fields.length === 0) return;
    values.push(id);
    db.run(`UPDATE operation_history SET ${fields.join(', ')} WHERE id = ?`, values as (string | number | null)[]);
    this.persist();
  }

  listOperations(limit = 200): OperationRecord[] {
    const db = this.ensureDb();
    const res = db.exec(
      `SELECT id, timestamp, operation_type, category, device_serial, device_model, status, summary, details, duration_ms
       FROM operation_history ORDER BY id DESC LIMIT ?`,
      [limit]
    );
    if (!res[0]) return [];
    return res[0].values.map((r) => ({
      id: Number(r[0]),
      timestamp: String(r[1]),
      operationType: String(r[2]),
      category: String(r[3]) as OperationRecord['category'],
      deviceSerial: r[4] ? String(r[4]) : null,
      deviceModel: r[5] ? String(r[5]) : null,
      status: String(r[6]) as OperationRecord['status'],
      summary: String(r[7]),
      details: String(r[8]),
      durationMs: Number(r[9]),
    }));
  }

  clearOperations(): void {
    const db = this.ensureDb();
    db.run('DELETE FROM operation_history');
    this.persist();
  }

  saveDiagnosticReport(report: DiagnosticReport): DiagnosticReport {
    const db = this.ensureDb();
    db.run(
      `INSERT INTO diagnostic_reports (generated_at, app_version, device_serial, device_model, overall_status, report_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        report.generatedAt,
        report.appVersion,
        report.deviceSerial,
        report.deviceModel,
        report.overallStatus,
        JSON.stringify(report),
      ]
    );
    const idRes = db.exec('SELECT last_insert_rowid()');
    const id = idRes[0] ? Number(idRes[0].values[0][0]) : 0;
    this.persist();
    return { ...report, id };
  }

  listDiagnosticReports(limit = 30): DiagnosticReport[] {
    const db = this.ensureDb();
    const res = db.exec(
      'SELECT id, report_json FROM diagnostic_reports ORDER BY id DESC LIMIT ?',
      [limit]
    );
    if (!res[0]) return [];
    return res[0].values.map((r) => {
      const parsed = JSON.parse(String(r[1])) as DiagnosticReport;
      return { ...parsed, id: Number(r[0]) };
    });
  }

  addLog(level: AppLogEntry['level'], source: string, message: string): void {
    if (!this.db) return;
    this.db.run(
      'INSERT INTO app_logs (timestamp, level, source, message) VALUES (?, ?, ?, ?)',
      [new Date().toISOString(), level, source, message]
    );
    this.persist();
  }

  listLogs(limit = 300): AppLogEntry[] {
    const db = this.ensureDb();
    const res = db.exec(
      'SELECT id, timestamp, level, source, message FROM app_logs ORDER BY id DESC LIMIT ?',
      [limit]
    );
    if (!res[0]) return [];
    return res[0].values.map((r) => ({
      id: Number(r[0]),
      timestamp: String(r[1]),
      level: String(r[2]) as AppLogEntry['level'],
      source: String(r[3]),
      message: String(r[4]),
    }));
  }

  clearLogs(): void {
    const db = this.ensureDb();
    db.run('DELETE FROM app_logs');
    this.persist();
  }

  // --- Service Tickets (Work Orders) ---
  listServiceTickets(): ServiceTicket[] {
    const db = this.ensureDb();
    const res = db.exec(
      `SELECT id, ticket_number, customer_name, customer_contact, device_serial, device_model, reported_issue, status, technician_notes, created_at, updated_at
       FROM service_tickets ORDER BY id DESC LIMIT 200`
    );
    if (!res[0]) return [];
    return res[0].values.map((r) => ({
      id: Number(r[0]),
      ticketNumber: String(r[1]),
      customerName: String(r[2]),
      customerContact: String(r[3]),
      deviceSerial: String(r[4]),
      deviceModel: String(r[5]),
      reportedIssue: String(r[6]),
      status: String(r[7]) as ServiceTicket['status'],
      technicianNotes: String(r[8]),
      createdAt: String(r[9]),
      updatedAt: String(r[10]),
    }));
  }

  createServiceTicket(
    input: Omit<ServiceTicket, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt'>
  ): ServiceTicket {
    const db = this.ensureDb();
    const now = new Date().toISOString();
    const ticketNumber = `GSF-${Date.now().toString().slice(-6)}`;
    db.run(
      `INSERT INTO service_tickets (ticket_number, customer_name, customer_contact, device_serial, device_model, reported_issue, status, technician_notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ticketNumber,
        input.customerName,
        input.customerContact,
        input.deviceSerial,
        input.deviceModel,
        input.reportedIssue,
        input.status,
        input.technicianNotes,
        now,
        now,
      ]
    );
    const idRes = db.exec('SELECT last_insert_rowid()');
    const id = idRes[0] ? Number(idRes[0].values[0][0]) : 0;
    this.persist();
    return { ...input, id, ticketNumber, createdAt: now, updatedAt: now };
  }

  updateServiceTicket(
    id: number,
    update: Partial<Pick<ServiceTicket, 'status' | 'technicianNotes' | 'reportedIssue' | 'deviceModel'>>
  ): void {
    const db = this.ensureDb();
    const fields: string[] = ['updated_at = ?'];
    const values: (string | number | null)[] = [new Date().toISOString()];
    if (update.status !== undefined) {
      fields.push('status = ?');
      values.push(update.status);
    }
    if (update.technicianNotes !== undefined) {
      fields.push('technician_notes = ?');
      values.push(update.technicianNotes);
    }
    if (update.reportedIssue !== undefined) {
      fields.push('reported_issue = ?');
      values.push(update.reportedIssue);
    }
    if (update.deviceModel !== undefined) {
      fields.push('device_model = ?');
      values.push(update.deviceModel);
    }
    values.push(id);
    db.run(`UPDATE service_tickets SET ${fields.join(', ')} WHERE id = ?`, values);
    this.persist();
  }

  deleteServiceTicket(id: number): void {
    const db = this.ensureDb();
    db.run('DELETE FROM service_tickets WHERE id = ?', [id]);
    this.persist();
  }

  close(): void {
    if (this.db) {
      this.persist();
      this.db.close();
      this.db = null;
    }
  }
}
