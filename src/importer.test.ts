import { mapFields, normalizeTime, resolveDevice } from "./importer";
import type { FieldMapping, DeviceAlias } from "./types";

describe("mapFields", () => {
  const mapping: FieldMapping = {
    timestamp: ["time", "timestamp", "ts"],
    device: ["device_name", "equipment", "equip"],
    alarmCode: ["alarmId", "alarm_code", "code"],
    severity: ["level", "severity", "priority"],
    message: ["description", "message", "msg"],
  };

  it("maps fields by first matching key", () => {
    const raw = {
      time: "t1",
      device_name: "d1",
      alarmId: "a1",
      level: "high",
      description: "msg1",
    };
    const mapped = mapFields(raw, mapping);
    expect(mapped.timestamp).toBe("t1");
    expect(mapped.device).toBe("d1");
    expect(mapped.alarmCode).toBe("a1");
    expect(mapped.severity).toBe("high");
    expect(mapped.message).toBe("msg1");
  });

  it("falls back to later candidates when earlier ones are missing", () => {
    const raw = {
      ts: "t2",
      equip: "d2",
      code: "a2",
      priority: "P1",
      msg: "msg2",
    };
    const mapped = mapFields(raw, mapping);
    expect(mapped.timestamp).toBe("t2");
    expect(mapped.device).toBe("d2");
    expect(mapped.alarmCode).toBe("a2");
    expect(mapped.severity).toBe("P1");
    expect(mapped.message).toBe("msg2");
  });

  it("returns undefined for fields with no matching key", () => {
    const raw = { time: "t1" };
    const mapped = mapFields(raw, mapping);
    expect(mapped.timestamp).toBe("t1");
    expect(mapped.device).toBeUndefined();
  });
});

describe("normalizeTime", () => {
  it("parses UTC timestamp and converts to target timezone", () => {
    const result = normalizeTime("2025-03-15T00:00:00Z", "+08:00");
    expect(result).not.toBeNull();
    expect(result!.timestampMs).toBe(
      new Date("2025-03-15T00:00:00Z").getTime(),
    );
    expect(result!.timestamp).toContain("2025-03-15T08:00:00");
  });

  it("parses +08:00 timestamp and keeps it correct", () => {
    const result = normalizeTime("2025-03-15T08:00:00+08:00", "+08:00");
    expect(result).not.toBeNull();
    expect(result!.timestampMs).toBe(
      new Date("2025-03-15T00:00:00Z").getTime(),
    );
    expect(result!.timestamp).toContain("2025-03-15T08:00:00");
  });

  it("parses +09:00 timestamp and converts to +08:00 target", () => {
    const result = normalizeTime("2025-03-15T09:00:00+09:00", "+08:00");
    expect(result).not.toBeNull();
    const expectedMs = new Date("2025-03-15T00:00:00Z").getTime();
    expect(result!.timestampMs).toBe(expectedMs);
    expect(result!.timestamp).toContain("2025-03-15T08:00:00");
  });

  it("returns null for invalid timestamp", () => {
    expect(normalizeTime("INVALID", "+08:00")).toBeNull();
    expect(normalizeTime("", "+08:00")).toBeNull();
    expect(normalizeTime(null, "+08:00")).toBeNull();
    expect(normalizeTime(undefined, "+08:00")).toBeNull();
  });

  it("sorts alarms across timezones correctly (UTC vs +08:00)", () => {
    const utc = normalizeTime("2025-03-15T00:00:00Z", "+08:00");
    const beijing = normalizeTime("2025-03-15T08:00:00+08:00", "+08:00");
    expect(utc!.timestampMs).toBe(beijing!.timestampMs);
  });

  it("sorts alarms across timezones correctly (+09:00 vs UTC)", () => {
    const tokyo = normalizeTime("2025-03-15T09:00:00+09:00", "+08:00");
    const utc = normalizeTime("2025-03-15T00:00:00Z", "+08:00");
    expect(tokyo!.timestampMs).toBe(utc!.timestampMs);
  });
});

describe("resolveDevice", () => {
  const aliases: DeviceAlias[] = [
    { canonical: "PLC-1", aliases: ["1号可编程逻辑控制器", "PLC1", "plc-1"] },
    { canonical: "PLC-2", aliases: ["2号可编程逻辑控制器", "PLC2", "plc-2"] },
  ];

  it("resolves alias to canonical name", () => {
    expect(resolveDevice("1号可编程逻辑控制器", aliases)).toBe("PLC-1");
    expect(resolveDevice("2号可编程逻辑控制器", aliases)).toBe("PLC-2");
  });

  it("resolves case-insensitively", () => {
    expect(resolveDevice("plc-1", aliases)).toBe("PLC-1");
    expect(resolveDevice("PLC1", aliases)).toBe("PLC-1");
  });

  it("returns original if no alias matches", () => {
    expect(resolveDevice("UNKNOWN-DEVICE", aliases)).toBe("UNKNOWN-DEVICE");
  });

  it("returns canonical as-is when passed directly", () => {
    expect(resolveDevice("PLC-1", aliases)).toBe("PLC-1");
  });
});
