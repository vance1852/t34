import type { NormalizedAlarm, AssociationRule, ExplainResult } from "./types";

export function findAssociations(
  alarms: NormalizedAlarm[],
  windowMs: number,
  minSupport: number,
  minConfidence: number,
  minLift: number,
): AssociationRule[] {
  const sorted = [...alarms].sort((a, b) => a.timestampMs - b.timestampMs);
  const totalAlarms = sorted.length;

  const codeCounts = new Map<string, number>();
  for (const alarm of sorted) {
    codeCounts.set(alarm.alarmCode, (codeCounts.get(alarm.alarmCode) ?? 0) + 1);
  }

  const transitionKey = (a: string, b: string) => `${a}->${b}`;
  const transitionCounts = new Map<string, number>();
  const transitionDelays = new Map<string, number[]>();

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      const delay = b.timestampMs - a.timestampMs;
      if (delay > windowMs) break;
      if (a.alarmCode === b.alarmCode) continue;
      const key = transitionKey(a.alarmCode, b.alarmCode);
      transitionCounts.set(key, (transitionCounts.get(key) ?? 0) + 1);
      const delays = transitionDelays.get(key) ?? [];
      delays.push(delay);
      transitionDelays.set(key, delays);
    }
  }

  const rules: AssociationRule[] = [];

  for (const [key, transitionCount] of transitionCounts) {
    const [antecedent, consequent] = key.split("->");
    const antecedentCount = codeCounts.get(antecedent) ?? 0;
    const consequentCount = codeCounts.get(consequent) ?? 0;
    const confidence = transitionCount / antecedentCount;
    const pB = consequentCount / totalAlarms;
    const lift = confidence / pB;
    const delays = transitionDelays.get(key) ?? [];
    const avgDelayMs = delays.reduce((sum, d) => sum + d, 0) / delays.length;

    const reverseKey = transitionKey(consequent, antecedent);
    const reverseTransitionCount = transitionCounts.get(reverseKey) ?? 0;
    const reverseConfidence = reverseTransitionCount / consequentCount;
    const isDirectionSafe = confidence > reverseConfidence;

    if (
      transitionCount >= minSupport &&
      confidence >= minConfidence &&
      lift >= minLift
    ) {
      rules.push({
        antecedent,
        consequent,
        support: transitionCount,
        confidence,
        lift,
        avgDelayMs,
        transitionCount,
        isDirectionSafe,
      });
    }
  }

  rules.sort((a, b) => {
    if (b.lift !== a.lift) return b.lift - a.lift;
    return b.confidence - a.confidence;
  });

  return rules;
}

export function explainAssociation(
  alarms: NormalizedAlarm[],
  rule: AssociationRule,
  windowMs: number,
): ExplainResult {
  const sorted = [...alarms].sort((a, b) => a.timestampMs - b.timestampMs);

  const transitionDetails: ExplainResult["transitionDetails"] = [];
  const codeCounts = new Map<string, number>();
  for (const alarm of sorted) {
    codeCounts.set(alarm.alarmCode, (codeCounts.get(alarm.alarmCode) ?? 0) + 1);
  }

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    if (a.alarmCode !== rule.antecedent) continue;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (b.alarmCode !== rule.consequent) continue;
      const delay = b.timestampMs - a.timestampMs;
      if (delay > windowMs) break;
      transitionDetails.push({
        antecedentAlarm: a,
        consequentAlarm: b,
        delayMs: delay,
      });
    }
  }

  const reverseCount = (() => {
    let count = 0;
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      if (a.alarmCode !== rule.consequent) continue;
      for (let j = i + 1; j < sorted.length; j++) {
        const b = sorted[j];
        if (b.alarmCode !== rule.antecedent) continue;
        const delay = b.timestampMs - a.timestampMs;
        if (delay > windowMs) break;
        count++;
      }
    }
    return count;
  })();

  const consequentCount = codeCounts.get(rule.consequent) ?? 0;
  const reverseConfidence =
    consequentCount > 0 ? reverseCount / consequentCount : 0;
  const directionGuardPassed = rule.confidence > reverseConfidence;

  return {
    rule,
    transitionDetails,
    reverseStats: {
      reverseCount,
      reverseConfidence,
      directionGuardPassed,
    },
  };
}
