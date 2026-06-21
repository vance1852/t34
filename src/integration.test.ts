import { importAll } from "./importer";
import type { AppConfig } from "./types";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

function makeConfig(): AppConfig {
  return {
    fieldMappings: {
      csv: {
        timestamp: ["timestamp", "time", "ts"],
        device: ["equipment", "device_name", "equip", "device"],
        alarmCode: ["alarm_code", "alarmId", "code"],
        severity: ["severity", "level", "priority"],
        message: ["message", "msg", "description"],
      },
      json: {
        timestamp: ["time", "timestamp", "ts"],
        device: ["device_name", "equipment", "equip", "device"],
        alarmCode: ["alarmId", "alarm_code", "code"],
        severity: ["level", "severity", "priority"],
        message: ["description", "message", "msg"],
      },
      jsonl: {
        timestamp: ["ts", "time", "timestamp"],
        device: ["equip", "equipment", "device_name", "device"],
        alarmCode: ["code", "alarm_code", "alarmId"],
        severity: ["priority", "severity", "level"],
        message: ["msg", "message", "description"],
      },
    },
    deviceAliases: [
      { canonical: "PLC-1", aliases: ["1号可编程逻辑控制器", "PLC1"] },
      { canonical: "PLC-2", aliases: ["2号可编程逻辑控制器", "PLC2"] },
      { canonical: "PLC-3", aliases: ["3号可编程逻辑控制器", "PLC3"] },
    ],
    targetTimezone: "+08:00",
    dedupWindowMs: 60000,
    stormGapMs: 120000,
    associationWindowMs: 300000,
    minSupport: 2,
    minConfidence: 0.3,
    minLift: 1.0,
    falseAlarmSeverityThreshold: ["info"],
  };
}

describe("importAll dirty row isolation", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "alarm-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("isolates rows with invalid timestamps", () => {
    const csvContent = [
      "timestamp,equipment,alarm_code,severity,message",
      "INVALID_TS,PLC-1,E101,high,Motor overtemp",
      "2025-03-15T08:00:00+08:00,PLC-1,E102,medium,Vibration",
    ].join("\n");
    const filePath = path.join(tmpDir, "test.csv");
    fs.writeFileSync(filePath, csvContent);

    const result = importAll([filePath], makeConfig());
    expect(result.dirtyRows).toHaveLength(1);
    expect(result.dirtyRows[0].reason).toContain("timestamp");
    expect(result.alarms).toHaveLength(1);
    expect(result.alarms[0].alarmCode).toBe("E102");
  });

  it("isolates rows with missing device", () => {
    const csvContent = [
      "timestamp,equipment,alarm_code,severity,message",
      "2025-03-15T08:00:00+08:00,,E101,high,Motor",
    ].join("\n");
    const filePath = path.join(tmpDir, "test.csv");
    fs.writeFileSync(filePath, csvContent);

    const result = importAll([filePath], makeConfig());
    expect(result.dirtyRows).toHaveLength(1);
    expect(result.dirtyRows[0].reason).toContain("device");
  });

  it("isolates rows with missing alarm code", () => {
    const csvContent = [
      "timestamp,equipment,alarm_code,severity,message",
      "2025-03-15T08:00:00+08:00,PLC-1,,high,Motor",
    ].join("\n");
    const filePath = path.join(tmpDir, "test.csv");
    fs.writeFileSync(filePath, csvContent);

    const result = importAll([filePath], makeConfig());
    expect(result.dirtyRows).toHaveLength(1);
    expect(result.dirtyRows[0].reason).toContain("alarmCode");
  });

  it("isolates bad JSONL lines", () => {
    const jsonlContent = [
      '{"ts":"2025-03-15T08:00:00+08:00","equip":"PLC-1","code":"E101","priority":"P1","msg":"ok"}',
      '{"ts":"BAD","equip":"PLC-5","code":"E501","priority":"P1","msg":"corrupt"}',
    ].join("\n");
    const filePath = path.join(tmpDir, "test.jsonl");
    fs.writeFileSync(filePath, jsonlContent);

    const result = importAll([filePath], makeConfig());
    expect(result.dirtyRows).toHaveLength(1);
    expect(result.alarms).toHaveLength(1);
  });

  it("resolves device aliases during import", () => {
    const jsonContent = JSON.stringify([
      {
        time: "2025-03-15T00:00:00Z",
        device_name: "1号可编程逻辑控制器",
        alarmId: "E101",
        level: "critical",
        description: "test",
      },
    ]);
    const filePath = path.join(tmpDir, "scada_alarms.json");
    fs.writeFileSync(filePath, jsonContent);

    const result = importAll([filePath], makeConfig());
    expect(result.alarms).toHaveLength(1);
    expect(result.alarms[0].device).toBe("PLC-1");
    expect(result.alarms[0].originalDevice).toBe("1号可编程逻辑控制器");
  });

  it("normalizes severity levels", () => {
    const csvContent = [
      "timestamp,equipment,alarm_code,severity,message",
      "2025-03-15T08:00:00+08:00,PLC-1,E101,high,M1",
      "2025-03-15T08:01:00+08:00,PLC-1,E102,warning,M2",
      "2025-03-15T08:02:00+08:00,PLC-1,E103,info,M3",
    ].join("\n");
    const filePath = path.join(tmpDir, "test.csv");
    fs.writeFileSync(filePath, csvContent);

    const result = importAll([filePath], makeConfig());
    expect(result.alarms[0].severity).toBe("critical");
    expect(result.alarms[1].severity).toBe("warning");
    expect(result.alarms[2].severity).toBe("info");
  });

  it("reports source stats correctly", () => {
    const csvContent = [
      "timestamp,equipment,alarm_code,severity,message",
      "2025-03-15T08:00:00+08:00,PLC-1,E101,high,M1",
      "BAD,PLC-1,E102,high,M2",
    ].join("\n");
    const filePath = path.join(tmpDir, "test.csv");
    fs.writeFileSync(filePath, csvContent);

    const result = importAll([filePath], makeConfig());
    expect(result.sourceStats).toHaveLength(1);
    expect(result.sourceStats[0].total).toBe(2);
    expect(result.sourceStats[0].clean).toBe(1);
    expect(result.sourceStats[0].dirty).toBe(1);
  });
});
