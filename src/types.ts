export interface RawAlarmRecord {
  [key: string]: unknown;
}

export interface NormalizedAlarm {
  id: string;
  timestamp: string;
  timestampMs: number;
  device: string;
  originalDevice: string;
  alarmCode: string;
  severity: string;
  message: string;
  source: string;
}

export interface DirtyRow {
  raw: RawAlarmRecord;
  source: string;
  reason: string;
  lineIndex: number;
}

export interface FieldMapping {
  timestamp: string[];
  device: string[];
  alarmCode: string[];
  severity: string[];
  message: string[];
}

export interface DeviceAlias {
  canonical: string;
  aliases: string[];
}

export interface ImportResult {
  alarms: NormalizedAlarm[];
  dirtyRows: DirtyRow[];
  sourceStats: {
    source: string;
    total: number;
    clean: number;
    dirty: number;
  }[];
}

export interface DeduplicationResult {
  alarms: NormalizedAlarm[];
  duplicates: NormalizedAlarm[][];
  stats: {
    totalInput: number;
    uniqueOutput: number;
    duplicatesRemoved: number;
  };
}

export interface Storm {
  id: string;
  startTime: string;
  endTime: string;
  alarmCount: number;
  devices: string[];
  alarmCodes: string[];
  alarms: NormalizedAlarm[];
}

export interface AssociationRule {
  antecedent: string;
  consequent: string;
  support: number;
  confidence: number;
  lift: number;
  avgDelayMs: number;
  transitionCount: number;
  isDirectionSafe: boolean;
}

export interface ExplainResult {
  rule: AssociationRule;
  transitionDetails: {
    antecedentAlarm: NormalizedAlarm;
    consequentAlarm: NormalizedAlarm;
    delayMs: number;
  }[];
  reverseStats: {
    reverseCount: number;
    reverseConfidence: number;
    directionGuardPassed: boolean;
  };
}

export interface Report {
  generatedAt: string;
  totalAlarms: number;
  dirtyRowCount: number;
  deviceRanking: { device: string; count: number }[];
  alarmCodeRanking: { alarmCode: string; count: number }[];
  storms: Storm[];
  suspectedFalseAlarms: NormalizedAlarm[];
  rootCauseCandidates: AssociationRule[];
  associationRules: AssociationRule[];
  dirtyRows: DirtyRow[];
}

export interface AppConfig {
  fieldMappings: Record<string, FieldMapping>;
  deviceAliases: DeviceAlias[];
  targetTimezone: string;
  dedupWindowMs: number;
  stormGapMs: number;
  associationWindowMs: number;
  minSupport: number;
  minConfidence: number;
  minLift: number;
  falseAlarmSeverityThreshold: string[];
}
