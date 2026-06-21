import { deduplicate } from "./deduplicator";
import type { NormalizedAlarm } from "./types";

function makeAlarm(
  overrides: Partial<NormalizedAlarm> & {
    device: string;
    alarmCode: string;
    timestampMs: number;
  },
): NormalizedAlarm {
  return {
    id: `id-${overrides.device}-${overrides.alarmCode}-${overrides.timestampMs}`,
    timestamp: new Date(overrides.timestampMs).toISOString(),
    originalDevice: overrides.device,
    severity: "critical",
    message: "test",
    source: "test-source",
    ...overrides,
  };
}

describe("deduplicate", () => {
  it("returns all alarms when no duplicates", () => {
    const alarms: NormalizedAlarm[] = [
      makeAlarm({ device: "PLC-1", alarmCode: "E101", timestampMs: 1000 }),
      makeAlarm({ device: "PLC-2", alarmCode: "E201", timestampMs: 2000 }),
    ];
    const result = deduplicate(alarms, 60000);
    expect(result.alarms).toHaveLength(2);
    expect(result.stats.duplicatesRemoved).toBe(0);
  });

  it("merges alarms within window by device+code", () => {
    const alarms: NormalizedAlarm[] = [
      makeAlarm({ device: "PLC-1", alarmCode: "E101", timestampMs: 1000 }),
      makeAlarm({ device: "PLC-1", alarmCode: "E101", timestampMs: 30000 }),
      makeAlarm({ device: "PLC-1", alarmCode: "E101", timestampMs: 59000 }),
    ];
    const result = deduplicate(alarms, 60000);
    expect(result.alarms).toHaveLength(1);
    expect(result.stats.duplicatesRemoved).toBe(2);
    expect(result.alarms[0].timestampMs).toBe(1000);
  });

  it("keeps alarms separated by more than window", () => {
    const alarms: NormalizedAlarm[] = [
      makeAlarm({ device: "PLC-1", alarmCode: "E101", timestampMs: 1000 }),
      makeAlarm({ device: "PLC-1", alarmCode: "E101", timestampMs: 70000 }),
    ];
    const result = deduplicate(alarms, 60000);
    expect(result.alarms).toHaveLength(2);
  });

  it("does not merge alarms with different codes on same device", () => {
    const alarms: NormalizedAlarm[] = [
      makeAlarm({ device: "PLC-1", alarmCode: "E101", timestampMs: 1000 }),
      makeAlarm({ device: "PLC-1", alarmCode: "E102", timestampMs: 2000 }),
    ];
    const result = deduplicate(alarms, 60000);
    expect(result.alarms).toHaveLength(2);
  });

  it("does not merge same code on different devices", () => {
    const alarms: NormalizedAlarm[] = [
      makeAlarm({ device: "PLC-1", alarmCode: "E101", timestampMs: 1000 }),
      makeAlarm({ device: "PLC-2", alarmCode: "E101", timestampMs: 2000 }),
    ];
    const result = deduplicate(alarms, 60000);
    expect(result.alarms).toHaveLength(2);
  });

  it("preserves merged source list", () => {
    const alarms: NormalizedAlarm[] = [
      makeAlarm({
        device: "PLC-1",
        alarmCode: "E101",
        timestampMs: 1000,
        source: "plc_alarms.csv",
      }),
      makeAlarm({
        device: "PLC-1",
        alarmCode: "E101",
        timestampMs: 30000,
        source: "scada_alarms.json",
      }),
    ];
    const result = deduplicate(alarms, 60000);
    expect(result.alarms).toHaveLength(1);
    const sources = result.alarms[0].source.split(",").sort();
    expect(sources).toContain("plc_alarms.csv");
    expect(sources).toContain("scada_alarms.json");
  });

  it("picks lowest severity from merged cluster", () => {
    const alarms: NormalizedAlarm[] = [
      makeAlarm({
        device: "PLC-1",
        alarmCode: "E101",
        timestampMs: 1000,
        severity: "warning",
      }),
      makeAlarm({
        device: "PLC-1",
        alarmCode: "E101",
        timestampMs: 30000,
        severity: "critical",
      }),
    ];
    const result = deduplicate(alarms, 60000);
    expect(result.alarms[0].severity).toBe("critical");
  });

  it("tracks duplicates in result", () => {
    const alarms: NormalizedAlarm[] = [
      makeAlarm({ device: "PLC-1", alarmCode: "E101", timestampMs: 1000 }),
      makeAlarm({ device: "PLC-1", alarmCode: "E101", timestampMs: 5000 }),
      makeAlarm({ device: "PLC-1", alarmCode: "E101", timestampMs: 10000 }),
    ];
    const result = deduplicate(alarms, 60000);
    expect(result.duplicates).toHaveLength(1);
    expect(result.duplicates[0]).toHaveLength(2);
  });
});
