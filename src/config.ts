import { AppConfig } from "./types";

export const defaultConfig: AppConfig = {
  fieldMappings: {
    csv: {
      timestamp: ["timestamp", "time", "ts", "datetime", "date_time"],
      device: [
        "equipment",
        "device_name",
        "equip",
        "device",
        "device_id",
        "plant_unit",
      ],
      alarmCode: ["alarm_code", "alarmId", "code", "alarm_id", "fault_code"],
      severity: ["severity", "level", "priority", "alarm_level"],
      message: ["message", "msg", "description", "desc", "alarm_text"],
    },
    json: {
      timestamp: ["time", "timestamp", "ts", "datetime"],
      device: ["device_name", "equipment", "equip", "device"],
      alarmCode: ["alarmId", "alarm_code", "code", "alarm_id"],
      severity: ["level", "severity", "priority", "alarm_level"],
      message: ["description", "message", "msg", "desc"],
    },
    jsonl: {
      timestamp: ["ts", "time", "timestamp", "datetime"],
      device: ["equip", "equipment", "device_name", "device"],
      alarmCode: ["code", "alarm_code", "alarmId", "alarm_id"],
      severity: ["priority", "severity", "level", "alarm_level"],
      message: ["msg", "message", "description", "desc"],
    },
  },
  deviceAliases: [
    { canonical: "PLC-1", aliases: ["1号可编程逻辑控制器", "PLC1", "plc-1"] },
    { canonical: "PLC-2", aliases: ["2号可编程逻辑控制器", "PLC2", "plc-2"] },
    { canonical: "PLC-3", aliases: ["3号可编程逻辑控制器", "PLC3", "plc-3"] },
    { canonical: "PLC-4", aliases: ["4号可编程逻辑控制器", "PLC4", "plc-4"] },
  ],
  targetTimezone: "Asia/Shanghai",
  dedupWindowMs: 60_000,
  stormGapMs: 120_000,
  associationWindowMs: 300_000,
  minSupport: 2,
  minConfidence: 0.3,
  minLift: 1.0,
  falseAlarmSeverityThreshold: ["low", "info", "P3"],
};
