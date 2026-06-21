import type { NormalizedAlarm, Storm } from "./types";

export function detectStorms(
  alarms: NormalizedAlarm[],
  gapMs: number,
): Storm[] {
  const sorted = [...alarms].sort((a, b) => a.timestampMs - b.timestampMs);

  const clusters: NormalizedAlarm[][] = [];
  let current: NormalizedAlarm[] = [];

  for (const alarm of sorted) {
    if (current.length === 0) {
      current.push(alarm);
      continue;
    }
    if (alarm.timestampMs - current[current.length - 1].timestampMs > gapMs) {
      if (current.length >= 2) {
        clusters.push(current);
      }
      current = [alarm];
    } else {
      current.push(alarm);
    }
  }
  if (current.length >= 2) {
    clusters.push(current);
  }

  const storms: Storm[] = clusters.map((cluster, index) => {
    const devices = [...new Set(cluster.map((a) => a.device))];
    const alarmCodes = [...new Set(cluster.map((a) => a.alarmCode))];
    const startAlarm = cluster[0];
    const endAlarm = cluster[cluster.length - 1];
    return {
      id: `storm_${index + 1}`,
      startTime: startAlarm.timestamp,
      endTime: endAlarm.timestamp,
      alarmCount: cluster.length,
      devices,
      alarmCodes,
      alarms: cluster,
    };
  });

  return storms.sort((a, b) => a.startTime.localeCompare(b.startTime));
}
