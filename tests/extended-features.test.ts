import { describe, expect, it } from 'vitest';
import {
  isValidHostPort,
  isValidPairingCode,
  quoteRemoteShellArg,
} from '../src/main/security';
import { parseLogcatLine, parseLsLine } from '../src/main/services/adb-extended-service';

describe('Wireless ADB validation', () => {
  it('accepts valid IP:port and rejects injection attempts', () => {
    expect(isValidHostPort('192.168.1.20:5555')).toBe(true);
    expect(isValidHostPort('phone.local:37099')).toBe(true);
    expect(isValidHostPort('192.168.1.20')).toBe(false);
    expect(isValidHostPort('192.168.1.20:70000')).toBe(false);
    expect(isValidHostPort('1.2.3.4:5555; rm -rf /')).toBe(false);
  });

  it('requires a 6-digit pairing code', () => {
    expect(isValidPairingCode('123456')).toBe(true);
    expect(isValidPairingCode('12345')).toBe(false);
    expect(isValidPairingCode('12a456')).toBe(false);
  });
});

describe('Remote shell quoting', () => {
  it('safely quotes paths containing spaces and single quotes', () => {
    expect(quoteRemoteShellArg('/sdcard/My Files')).toBe("'/sdcard/My Files'");
    expect(quoteRemoteShellArg("/sdcard/it's")).toBe("'/sdcard/it'\\''s'");
  });
});

describe('File browser ls parser', () => {
  it('parses directories, files and symlinks from toybox ls -la', () => {
    const dir = parseLsLine('drwxrwx--x 4 root sdcard_rw 3488 2026-01-02 10:11 Download', '/sdcard');
    expect(dir).toMatchObject({ name: 'Download', path: '/sdcard/Download', isDirectory: true, isSymlink: false });

    const file = parseLsLine('-rw-rw---- 1 u0_a123 media_rw 1048576 2026-03-04 09:00 My Photo.jpg', '/sdcard/DCIM/');
    expect(file).toMatchObject({ name: 'My Photo.jpg', path: '/sdcard/DCIM/My Photo.jpg', isDirectory: false, size: 1048576 });

    const link = parseLsLine('lrw-r--r-- 1 root root 21 2026-01-01 00:00 sdcard -> /storage/self/primary', '/');
    expect(link).toMatchObject({ name: 'sdcard', isSymlink: true, isDirectory: true });

    expect(parseLsLine('total 48', '/sdcard')).toBeNull();
    expect(parseLsLine('drwxr-xr-x 2 root root 4096 2026-01-01 00:00 .', '/sdcard')).toBeNull();
  });
});

describe('Logcat threadtime parser', () => {
  it('extracts level and tag', () => {
    const l = parseLogcatLine('12-12 16:40:01.123  1234  5678 E AndroidRuntime: FATAL EXCEPTION: main');
    expect(l.level).toBe('E');
    expect(l.tag).toBe('AndroidRuntime');

    const unknown = parseLogcatLine('--------- beginning of crash');
    expect(unknown.level).toBe('?');
  });
});
