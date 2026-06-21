import type {
  NormalizedAlarm,
  ImportResult,
  DeduplicationResult,
  Storm,
  AssociationRule,
  Report,
  ExplainResult,
  AppConfig,
  DirtyRow,
} from "./types";
import { importAll } from "./importer";
import { deduplicate } from "./deduplicator";
import { detectStorms } from "./storm-detector";
import { findAssociations, explainAssociation } from "./associator";
import { generateReport, formatReportText } from "./report";
import { defaultConfig } from "./config";
import * as fs from "fs";
import * as path from "path";
import { Command } from "commander";

const DATA_DIR = path.resolve(process.cwd(), ".alarm-data");

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function saveIntermediate(name: string, data: unknown) {
  ensureDataDir();
  fs.writeFileSync(
    path.join(DATA_DIR, name),
    JSON.stringify(data, null, 2),
    "utf-8",
  );
}

function loadIntermediate<T>(name: string): T | null {
  const p = path.join(DATA_DIR, name);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf-8")) as T;
}

function resolveFiles(files: string[]): string[] {
  return files.map((f) => path.resolve(f));
}

function loadConfig(configPath?: string): AppConfig {
  if (configPath && fs.existsSync(configPath)) {
    const raw = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    return { ...defaultConfig, ...raw };
  }
  return defaultConfig;
}

function runImport(files: string[], config: AppConfig) {
  const resolved = resolveFiles(files);
  const result: ImportResult = importAll(resolved, config);
  saveIntermediate("imported.json", result.alarms);
  saveIntermediate("dirty.json", result.dirtyRows);

  console.log(
    `Imported ${result.alarms.length} alarms from ${resolved.length} files`,
  );
  for (const stat of result.sourceStats) {
    console.log(
      `  ${stat.source}: ${stat.total} total, ${stat.clean} clean, ${stat.dirty} dirty`,
    );
  }
}

function runStats() {
  const alarms = loadIntermediate<NormalizedAlarm[]>("imported.json");
  if (!alarms) {
    console.error("No imported data. Run 'import' first.");
    return;
  }

  const devices = new Map<string, number>();
  const codes = new Map<string, number>();
  const severities = new Map<string, number>();
  for (const a of alarms) {
    devices.set(a.device, (devices.get(a.device) ?? 0) + 1);
    codes.set(a.alarmCode, (codes.get(a.alarmCode) ?? 0) + 1);
    severities.set(a.severity, (severities.get(a.severity) ?? 0) + 1);
  }

  console.log(`Total alarms: ${alarms.length}`);
  console.log(`\nBy Device:`);
  for (const [k, v] of Array.from(devices.entries()).sort(
    (a, b) => b[1] - a[1],
  )) {
    console.log(`  ${k}: ${v}`);
  }
  console.log(`\nBy Alarm Code:`);
  for (const [k, v] of Array.from(codes.entries()).sort(
    (a, b) => b[1] - a[1],
  )) {
    console.log(`  ${k}: ${v}`);
  }
  console.log(`\nBy Severity:`);
  for (const [k, v] of Array.from(severities.entries()).sort(
    (a, b) => b[1] - a[1],
  )) {
    console.log(`  ${k}: ${v}`);
  }

  const sorted = [...alarms].sort((a, b) => a.timestampMs - b.timestampMs);
  if (sorted.length > 0) {
    console.log(
      `\nTime range: ${sorted[0].timestamp} ~ ${sorted[sorted.length - 1].timestamp}`,
    );
  }
}

function runDedup(config: AppConfig) {
  const alarms = loadIntermediate<NormalizedAlarm[]>("imported.json");
  if (!alarms) {
    console.error("No imported data. Run 'import' first.");
    return;
  }

  const result = deduplicate(alarms, config.dedupWindowMs);
  saveIntermediate("deduped.json", result.alarms);
  saveIntermediate("duplicates.json", result.duplicates);

  console.log(
    `Deduplication: ${result.stats.totalInput} -> ${result.stats.uniqueOutput} (${result.stats.duplicatesRemoved} removed)`,
  );
}

function runStorm(config: AppConfig) {
  const alarms = loadIntermediate<NormalizedAlarm[]>("deduped.json");
  if (!alarms) {
    console.error("No deduped data. Run 'import' then dedup first.");
    return;
  }

  const storms = detectStorms(alarms, config.stormGapMs);
  saveIntermediate("storms.json", storms);

  console.log(`Detected ${storms.length} alarm storms:`);
  for (const s of storms) {
    console.log(
      `  ${s.id}: ${s.startTime} ~ ${s.endTime} | ${s.alarmCount} alarms | devices: ${s.devices.join(", ")} | codes: ${s.alarmCodes.join(", ")}`,
    );
  }
}

function runAssociate(config: AppConfig) {
  const alarms = loadIntermediate<NormalizedAlarm[]>("deduped.json");
  if (!alarms) {
    console.error("No deduped data. Run 'import' then dedup first.");
    return;
  }

  const rules = findAssociations(
    alarms,
    config.associationWindowMs,
    config.minSupport,
    config.minConfidence,
    config.minLift,
  );
  saveIntermediate("rules.json", rules);

  console.log(`Found ${rules.length} association rules:`);
  for (const r of rules) {
    const dir = r.isDirectionSafe ? "SAFE" : "UNSAFE";
    console.log(
      `  ${r.antecedent} -> ${r.consequent} | support=${r.support} confidence=${r.confidence.toFixed(3)} lift=${r.lift.toFixed(3)} avgDelay=${(r.avgDelayMs / 1000).toFixed(1)}s [${dir}]`,
    );
  }
}

function runExplain(antecedent: string, consequent: string, config: AppConfig) {
  const alarms = loadIntermediate<NormalizedAlarm[]>("deduped.json");
  if (!alarms) {
    console.error("No deduped data.");
    return;
  }

  const rules = loadIntermediate<AssociationRule[]>("rules.json");
  if (!rules) {
    console.error("No association rules. Run 'associate' first.");
    return;
  }

  const rule = rules.find(
    (r) => r.antecedent === antecedent && r.consequent === consequent,
  );
  if (!rule) {
    console.error(`Rule ${antecedent} -> ${consequent} not found.`);
    return;
  }

  const explanation: ExplainResult = explainAssociation(
    alarms,
    rule,
    config.associationWindowMs,
  );

  console.log(`\nExplanation: ${antecedent} -> ${consequent}`);
  console.log(`  Confidence: ${explanation.rule.confidence.toFixed(3)}`);
  console.log(`  Lift: ${explanation.rule.lift.toFixed(3)}`);
  console.log(
    `  Avg Delay: ${(explanation.rule.avgDelayMs / 1000).toFixed(1)}s`,
  );
  console.log(
    `  Direction: ${explanation.rule.isDirectionSafe ? "SAFE (A likely causes B)" : "UNSAFE (B likely causes A, not the other way)"}`,
  );
  console.log(
    `  Reverse: ${explanation.reverseStats.reverseCount} transitions, confidence=${explanation.reverseStats.reverseConfidence.toFixed(3)}`,
  );
  console.log(`\n  Transition instances:`);
  for (const t of explanation.transitionDetails.slice(0, 10)) {
    console.log(
      `    ${t.antecedentAlarm.timestamp} [${t.antecedentAlarm.device}] -> ${t.consequentAlarm.timestamp} [${t.consequentAlarm.device}] (delay: ${(t.delayMs / 1000).toFixed(1)}s)`,
    );
  }
}

function runExport(outputPath: string, config: AppConfig) {
  const alarms = loadIntermediate<NormalizedAlarm[]>("deduped.json");
  const dirtyRows = loadIntermediate<DirtyRow[]>("dirty.json");
  const storms = loadIntermediate<Storm[]>("storms.json");
  const rules = loadIntermediate<AssociationRule[]>("rules.json");

  if (!alarms) {
    console.error("No data to export. Run the full pipeline first.");
    return;
  }

  const report: Report = generateReport(
    alarms,
    storms ?? [],
    rules ?? [],
    dirtyRows ?? [],
    config.falseAlarmSeverityThreshold,
  );

  const ext = path.extname(outputPath).toLowerCase();
  if (ext === ".json") {
    fs.writeFileSync(outputPath, JSON.stringify(report, null, 2), "utf-8");
  } else {
    fs.writeFileSync(outputPath, formatReportText(report), "utf-8");
  }

  console.log(`Report exported to ${outputPath}`);
}

export function buildCli(): Command {
  const program = new Command();

  program
    .name("alarm-cli")
    .description(
      "Industrial alarm log merger, cleaner, and root-cause analyzer",
    )
    .version("1.0.0")
    .option("-c, --config <path>", "path to config JSON");

  program
    .command("import")
    .description("Import alarm logs from CSV/JSON/JSONL files")
    .argument("<files...>", "log file paths")
    .action((files: string[]) => {
      const opts = program.opts();
      const config = loadConfig(opts.config);
      runImport(files, config);
    });

  program
    .command("stats")
    .description("Show alarm statistics from imported data")
    .action(() => {
      runStats();
    });

  program
    .command("dedup")
    .description("Deduplicate alarms by device+code+time window")
    .action(() => {
      const opts = program.opts();
      const config = loadConfig(opts.config);
      runDedup(config);
    });

  program
    .command("storm")
    .description("Detect alarm storms by time-density clustering")
    .action(() => {
      const opts = program.opts();
      const config = loadConfig(opts.config);
      runStorm(config);
    });

  program
    .command("associate")
    .description("Find root-cause associations between alarm codes")
    .action(() => {
      const opts = program.opts();
      const config = loadConfig(opts.config);
      runAssociate(config);
    });

  program
    .command("explain")
    .description("Explain a specific association rule")
    .argument("<antecedent>", "antecedent alarm code")
    .argument("<consequent>", "consequent alarm code")
    .action((antecedent: string, consequent: string) => {
      const opts = program.opts();
      const config = loadConfig(opts.config);
      runExplain(antecedent, consequent, config);
    });

  program
    .command("export")
    .description("Export full analysis report")
    .argument("<output>", "output file path (.txt or .json)")
    .action((output: string) => {
      const opts = program.opts();
      const config = loadConfig(opts.config);
      runExport(path.resolve(output), config);
    });

  return program;
}

export function main() {
  buildCli().parse();
}

main();
