import { detectStorms } from "./storm-detector";
import type { NormalizedAlarm } from "./types";

function makeAlarm(
  ms: number,
  device = "PLC-1",
  code = "E101",
): NormalizedAlarm {
  return {
    id: `id-${ms}`,
    timestamp: new Date(ms).toISOString(),
    timestampMs: ms,
    device,
    originalDevice: device,
    alarmCode: code,
    severity: "critical",
    message: "test",
    source: "test",
  };
}

describe("detectStorms", () => {
  it("returns empty for no alarms", () => {
    expect(detectStorms([], 120000)).toEqual([]);
  });

  it("returns empty for single alarm (no storm)", () => {
    expect(detectStorms([makeAlarm(1000)], 120000)).toEqual([]);
  });

  it("clusters close alarms into a storm", () => {
    const alarms = [makeAlarm(1000), makeAlarm(5000), makeAlarm(10000)];
    const storms = detectStorms(alarms, 120000);
    expect(storms).toHaveLength(1);
    expect(storms[0].alarmCount).toBe(3);
    expect(storms[0].id).toBe("storm_1");
  });

  it("splits storms when gap exceeds threshold", () => {
    const alarms = [
      makeAlarm(1000),
      makeAlarm(5000),
      makeAlarm(200000),
      makeAlarm(205000),
    ];
    const storms = detectStorms(alarms, 120000);
    expect(storms).toHaveLength(2);
    expect(storms[0].alarmCount).toBe(2);
    expect(storms[1].alarmCount).toBe(2);
  });

  it("isolates single alarm between storms", () => {
    const alarms = [
      makeAlarm(1000),
      makeAlarm(5000),
      makeAlarm(100000),
      makeAlarm(300000),
      makeAlarm(305000),
    ];
    const storms = detectStorms(alarms, 120000);
    expect(storms).toHaveLength(2);
    expect(storms[0].alarmCount).toBe(3);
    expect(storms[1].alarmCount).toBe(2);
  });

  it("collects unique devices and alarm codes per storm", () => {
    const alarms = [
      makeAlarm(1000, "PLC-1", "E101"),
      makeAlarm(5000, "PLC-2", "E201"),
      makeAlarm(10000, "PLC-1", "E101"),
    ];
    const storms = detectStorms(alarms, 120000);
    expect(storms).toHaveLength(1);
    expect(storms[0].devices.sort()).toEqual(["PLC-1", "PLC-2"].sort());
    expect(storms[0].alarmCodes.sort()).toEqual(["E101", "E201"].sort());
  });

  it("sets startTime and endTime correctly", () => {
    const alarms = [makeAlarm(5000), makeAlarm(1000), makeAlarm(10000)];
    const storms = detectStorms(alarms, 120000);
    expect(storms[0].startTime).toBe(
      alarms.sort((a, b) => a.timestampMs - b.timestampMs)[0].timestamp,
    );
    expect(storms[0].endTime).toBe(
      alarms.sort((a, b) => b.timestampMs - a.timestampMs)[0].timestamp,
    );
  });
});
