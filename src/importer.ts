import type {
  RawAlarmRecord,
  NormalizedAlarm,
  DirtyRow,
  FieldMapping,
  DeviceAlias,
  ImportResult,
  AppConfig,
} from "./types";
import * as fs from "fs";
import * as path from "path";
import { parse } from "csv-parse/sync";
import dayjs from "dayjs";

const SEVERITY_MAP: Record<string, string> = {
  critical: "critical",
  high: "critical",
  p0: "critical",
  p1: "critical",
  medium: "warning",
  warning: "warning",
  p2: "warning",
  low: "info",
  info: "info",
  p3: "info",
};

const NAMED_TZ_OFFSETS: Record<string, number> = {
  "Asia/Shanghai": 480,
  "Asia/Tokyo": 540,
  "Asia/Seoul": 540,
  "Asia/Singapore": 480,
  "America/New_York": -300,
  "America/Chicago": -360,
  "America/Los_Angeles": -480,
  "Europe/London": 0,
  "Europe/Berlin": 60,
  UTC: 0,
};

function parseTzOffset(tz: string): number {
  if (NAMED_TZ_OFFSETS[tz]) return NAMED_TZ_OFFSETS[tz];
  const match = tz.match(/^([+-])(\d{2}):(\d{2})$/);
  if (!match) return 0;
  const sign = match[1] === "+" ? 1 : -1;
  const hours = parseInt(match[2], 10);
  const minutes = parseInt(match[3], 10);
  return sign * (hours * 60 + minutes);
}

function formatTzOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  return `${sign}${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function mapFields(
  raw: RawAlarmRecord,
  mapping: FieldMapping,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [field, candidates] of Object.entries(mapping)) {
    for (const candidate of candidates as string[]) {
      if (raw[candidate] !== undefined) {
        result[field] = raw[candidate];
        break;
      }
    }
  }
  return result;
}

export function normalizeTime(
  rawTs: unknown,
  targetTz: string,
): { timestamp: string; timestampMs: number } | null {
  if (rawTs == null) return null;
  const tsStr = String(rawTs).trim();
  if (tsStr === "") return null;
  const parsed = dayjs(tsStr);
  if (!parsed.isValid()) return null;
  const timestampMs = parsed.valueOf();
  const offsetMinutes = parseTzOffset(targetTz);
  const localMs = timestampMs + offsetMinutes * 60000;
  const localDate = new Date(localMs);
  const y = localDate.getUTCFullYear();
  const mo = String(localDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(localDate.getUTCDate()).padStart(2, "0");
  const h = String(localDate.getUTCHours()).padStart(2, "0");
  const mi = String(localDate.getUTCMinutes()).padStart(2, "0");
  const s = String(localDate.getUTCSeconds()).padStart(2, "0");
  const timestamp = `${y}-${mo}-${d}T${h}:${mi}:${s}${formatTzOffset(offsetMinutes)}`;
  return { timestamp, timestampMs };
}

export function resolveDevice(
  rawDevice: string,
  aliases: DeviceAlias[],
): string {
  if (!rawDevice) return rawDevice;
  const lower = rawDevice.toLowerCase();
  for (const alias of aliases) {
    if (alias.canonical.toLowerCase() === lower) return alias.canonical;
    for (const a of alias.aliases) {
      if (a.toLowerCase() === lower) return alias.canonical;
    }
  }
  return rawDevice;
}

function normalizeSeverity(raw: unknown): string {
  if (raw == null) return "info";
  const lower = String(raw).toLowerCase().trim();
  return SEVERITY_MAP[lower] ?? "info";
}

export function parseFile(
  filePath: string,
  sourceName: string,
  _config: AppConfig,
): RawAlarmRecord[] {
  const ext = path.extname(filePath).toLowerCase();
  const content = fs.readFileSync(filePath, "utf-8");
  if (ext === ".csv") {
    return parse(content, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    }) as RawAlarmRecord[];
  }
  if (ext === ".json") {
    return JSON.parse(content) as RawAlarmRecord[];
  }
  if (ext === ".jsonl") {
    return content
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => JSON.parse(line) as RawAlarmRecord);
  }
  throw new Error(`Unsupported file format: ${ext}`);
}

export function importAll(
  filePaths: string[],
  config: AppConfig,
): ImportResult {
  const alarms: NormalizedAlarm[] = [];
  const dirtyRows: DirtyRow[] = [];
  const sourceStats: ImportResult["sourceStats"] = [];

  for (const filePath of filePaths) {
    const sourceName = path.basename(filePath);
    const ext = path.extname(filePath).toLowerCase().replace(".", "");
    const mapping =
      config.fieldMappings[sourceName] ??
      config.fieldMappings[ext] ??
      config.fieldMappings["default"];
    let records: RawAlarmRecord[];

    try {
      records = parseFile(filePath, sourceName, config);
    } catch {
      sourceStats.push({ source: sourceName, total: 0, clean: 0, dirty: 0 });
      continue;
    }

    let clean = 0;
    let dirty = 0;

    for (let i = 0; i < records.length; i++) {
      const raw = records[i];

      if (!mapping) {
        dirtyRows.push({
          raw,
          source: sourceName,
          reason: "No field mapping found",
          lineIndex: i,
        });
        dirty++;
        continue;
      }

      const mapped = mapFields(raw, mapping);
      const timeResult = normalizeTime(mapped.timestamp, config.targetTimezone);

      if (!timeResult) {
        dirtyRows.push({
          raw,
          source: sourceName,
          reason: "Invalid or missing timestamp",
          lineIndex: i,
        });
        dirty++;
        continue;
      }

      const rawDevice = mapped.device != null ? String(mapped.device) : "";
      const alarmCode =
        mapped.alarmCode != null ? String(mapped.alarmCode) : "";

      if (!rawDevice || !alarmCode) {
        dirtyRows.push({
          raw,
          source: sourceName,
          reason: "Missing required field (device or alarmCode)",
          lineIndex: i,
        });
        dirty++;
        continue;
      }

      const device = resolveDevice(rawDevice, config.deviceAliases);
      const severity = normalizeSeverity(mapped.severity);
      const message = mapped.message != null ? String(mapped.message) : "";
      const id = `${sourceName}:${i}:${alarmCode}:${timeResult.timestampMs}`;

      alarms.push({
        id,
        timestamp: timeResult.timestamp,
        timestampMs: timeResult.timestampMs,
        device,
        originalDevice: rawDevice,
        alarmCode,
        severity,
        message,
        source: sourceName,
      });

      clean++;
    }

    sourceStats.push({
      source: sourceName,
      total: records.length,
      clean,
      dirty,
    });
  }

  return { alarms, dirtyRows, sourceStats };
}
