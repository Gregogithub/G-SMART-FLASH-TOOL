import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface ResolvedTool {
  available: boolean;
  path: string | null;
  version: string | null;
  source: 'custom' | 'bundled' | 'sdk' | 'path' | 'missing';
}

function getCandidatePaths(
  binaryName: 'adb' | 'fastboot',
  customPath?: string
): { path: string; source: 'custom' | 'bundled' | 'sdk' | 'path' }[] {
  const exe = process.platform === 'win32' ? `${binaryName}.exe` : binaryName;
  const candidates: { path: string; source: 'custom' | 'bundled' | 'sdk' | 'path' }[] = [];

  if (customPath && customPath.trim()) {
    candidates.push({ path: customPath.trim(), source: 'custom' });
  }

  // Check bundled platform-tools inside packaged resources or project resources/
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath || '';
  const bundledDirs = [
    resourcesPath ? path.join(resourcesPath, 'platform-tools') : '',
    path.join(process.cwd(), 'resources', 'platform-tools'),
  ].filter(Boolean);
  for (const dir of bundledDirs) {
    candidates.push({ path: path.join(dir, exe), source: 'bundled' });
  }

  const localAppData = process.env.LOCALAPPDATA || '';
  const androidHome = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '';

  const sdkDirs = [
    androidHome ? path.join(androidHome, 'platform-tools') : '',
    localAppData ? path.join(localAppData, 'Android', 'Sdk', 'platform-tools') : '',
    'C:\\platform-tools',
    'C:\\Android\\platform-tools',
    'C:\\Program Files\\Android\\platform-tools',
    'C:\\Program Files (x86)\\Android\\platform-tools',
  ].filter(Boolean);

  for (const dir of sdkDirs) {
    candidates.push({ path: path.join(dir, exe), source: 'sdk' });
  }

  candidates.push({ path: exe, source: 'path' });
  return candidates;
}

export async function resolvePlatformTool(
  binaryName: 'adb' | 'fastboot',
  customPath?: string
): Promise<ResolvedTool> {
  const candidates = getCandidatePaths(binaryName, customPath);

  for (const candidate of candidates) {
    if (candidate.source !== 'path' && !fs.existsSync(candidate.path)) {
      continue;
    }
    try {
      const { stdout, stderr } = await execFileAsync(candidate.path, ['--version'], {
        timeout: 4000,
        windowsHide: true,
      });
      const combined = `${stdout}\n${stderr}`.trim();
      const firstLine = combined.split(/\r?\n/).find((l) => l.trim().length > 0) || 'Available';
      return {
        available: true,
        path: candidate.path,
        version: firstLine.trim(),
        source: candidate.source,
      };
    } catch {
      // try next candidate
    }
  }

  return {
    available: false,
    path: null,
    version: null,
    source: 'missing',
  };
}
