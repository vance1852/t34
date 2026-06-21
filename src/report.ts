import type {
  NormalizedAlarm,
  AssociationRule,
  Storm,
  DirtyRow,
  Report,
} from "./types";

export function generateReport(
  alarms: NormalizedAlarm[],
  storms: Storm[],
  rules: AssociationRule[],
  dirtyRows: DirtyRow[],
  falseAlarmSeverities: string[],
): Report {
  const deviceCounts = new Map<string, number>();
  const codeCounts = new Map<string, number>();

  for (const alarm of alarms) {
    deviceCounts.set(alarm.device, (deviceCounts.get(alarm.device) ?? 0) + 1);
    codeCounts.set(alarm.alarmCode, (codeCounts.get(alarm.alarmCode) ?? 0) + 1);
  }

  const deviceRanking = Array.from(deviceCounts.entries())
    .map(([device, count]) => ({ device, count }))
    .sort((a, b) => b.count - a.count);

  const alarmCodeRanking = Array.from(codeCounts.entries())
    .map(([alarmCode, count]) => ({ alarmCode, count }))
    .sort((a, b) => b.count - a.count);

  const suspectedFalseAlarms = alarms.filter((a) =>
    falseAlarmSeverities.includes(a.severity),
  );

  const rootCauseCandidates = rules.filter((r) => r.isDirectionSafe);

  return {
    generatedAt: new Date().toISOString(),
    totalAlarms: alarms.length,
    dirtyRowCount: dirtyRows.length,
    deviceRanking,
    alarmCodeRanking,
    storms,
    suspectedFalseAlarms,
    rootCauseCandidates,
    associationRules: rules,
    dirtyRows,
  };
}

export function formatReportText(report: Report): string {
  const lines: string[] = [];

  lines.push("=== Alarm Analysis Report ===");
  lines.push(`Generated: ${report.generatedAt}`);
  lines.push(`Total alarms: ${report.totalAlarms}`);
  lines.push(`Dirty rows isolated: ${report.dirtyRowCount}`);
  lines.push("");

  lines.push("--- Device Ranking ---");
  for (const item of report.deviceRanking) {
    lines.push(`  ${item.device}: ${item.count}`);
  }
  lines.push("");

  lines.push("--- Alarm Code Ranking ---");
  for (const item of report.alarmCodeRanking) {
    lines.push(`  ${item.alarmCode}: ${item.count}`);
  }
  lines.push("");

  lines.push("--- Storms ---");
  for (const storm of report.storms) {
    lines.push(
      `  ${storm.id}: ${storm.startTime} ~ ${storm.endTime} | ${storm.alarmCount} alarms | devices: ${storm.devices.join(", ")} | codes: ${storm.alarmCodes.join(", ")}`,
    );
  }
  lines.push("");

  lines.push("--- Suspected False Alarms ---");
  for (const alarm of report.suspectedFalseAlarms) {
    lines.push(
      `  [${alarm.alarmCode}] ${alarm.device} @ ${alarm.timestamp} (${alarm.severity})`,
    );
  }
  lines.push("");

  lines.push("--- Root Cause Candidates (direction-safe) ---");
  for (const rule of report.rootCauseCandidates) {
    lines.push(
      `  ${rule.antecedent} -> ${rule.consequent} | support=${rule.support} confidence=${rule.confidence.toFixed(3)} lift=${rule.lift.toFixed(3)} avgDelay=${(rule.avgDelayMs / 1000).toFixed(1)}s`,
    );
  }
  lines.push("");

  lines.push("--- All Association Rules ---");
  for (const rule of report.associationRules) {
    const dir = rule.isDirectionSafe ? "SAFE" : "UNSAFE";
    lines.push(
      `  ${rule.antecedent} -> ${rule.consequent} | support=${rule.support} confidence=${rule.confidence.toFixed(3)} lift=${rule.lift.toFixed(3)} avgDelay=${(rule.avgDelayMs / 1000).toFixed(1)}s [${dir}]`,
    );
  }
  lines.push("");

  lines.push("--- Isolated Dirty Rows ---");
  for (const row of report.dirtyRows) {
    lines.push(`  [${row.source}:${row.lineIndex}] ${row.reason}`);
  }

  return lines.join("\n");
}
