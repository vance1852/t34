import type { NormalizedAlarm, DeduplicationResult } from "./types";

const SEVERITY_ORDER: Record<string, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

function getSeverityRank(severity: string): number {
  return SEVERITY_ORDER[severity.toLowerCase()] ?? 3;
}

export function deduplicate(
  alarms: NormalizedAlarm[],
  windowMs: number,
): DeduplicationResult {
  const sorted = [...alarms].sort((a, b) => a.timestampMs - b.timestampMs);

  const groups = new Map<string, NormalizedAlarm[]>();
  for (const alarm of sorted) {
    const key = alarm.device + "|" + alarm.alarmCode;
    let group = groups.get(key);
    if (!group) {
      group = [];
      groups.set(key, group);
    }
    group.push(alarm);
  }

  const representatives: NormalizedAlarm[] = [];
  const duplicates: NormalizedAlarm[][] = [];

  for (const group of Array.from(groups.values())) {
    let cluster: NormalizedAlarm[] = [group[0]];

    for (let i = 1; i < group.length; i++) {
      const earliest = cluster[0].timestampMs;
      if (group[i].timestampMs - earliest <= windowMs) {
        cluster.push(group[i]);
      } else {
        finalizeCluster(cluster, representatives, duplicates);
        cluster = [group[i]];
      }
    }

    finalizeCluster(cluster, representatives, duplicates);
  }

  representatives.sort((a, b) => a.timestampMs - b.timestampMs);

  return {
    alarms: representatives,
    duplicates,
    stats: {
      totalInput: alarms.length,
      uniqueOutput: representatives.length,
      duplicatesRemoved: alarms.length - representatives.length,
    },
  };
}

function finalizeCluster(
  cluster: NormalizedAlarm[],
  representatives: NormalizedAlarm[],
  duplicates: NormalizedAlarm[][],
): void {
  if (cluster.length === 1) {
    representatives.push(cluster[0]);
    return;
  }

  const earliest = cluster.reduce((min, a) =>
    a.timestampMs < min.timestampMs ? a : min,
  );
  const lowestSeverity = cluster.reduce((best, a) =>
    getSeverityRank(a.severity) < getSeverityRank(best.severity) ? a : best,
  );

  const mergedSources = Array.from(
    new Set(cluster.flatMap((a) => a.source.split(","))),
  ).sort();

  const representative: NormalizedAlarm = {
    ...earliest,
    severity: lowestSeverity.severity,
    source: mergedSources.join(","),
  };

  representatives.push(representative);
  duplicates.push(cluster.filter((a) => a.id !== earliest.id));
}
