# alarm-cli — 工业报警日志离线分析工具

离线 CLI 工具，用于合并、清洗、聚类车间 PLC / 上位机 / 巡检系统产生的报警日志，并找出疑似根因报警。

## 安装

```bash
npm install
npm run build     # 编译 TypeScript
```

## 快速开始

```bash
# 1. 导入三份样例日志（CSV / JSON / JSONL）
npx ts-node src/cli.ts import samples/plc_alarms.csv samples/scada_alarms.json samples/patrol_alarms.jsonl

# 2. 查看导入后的统计
npx ts-node src/cli.ts stats

# 3. 去重（按 设备+报警码+60s 窗口）
npx ts-node src/cli.ts dedup

# 4. 识别报警风暴（相邻报警间隔 > 120s 则断开）
npx ts-node src/cli.ts storm

# 5. 关联分析（前后 5 分钟窗口）
npx ts-node src/cli.ts associate

# 6. 解释某条关联规则
npx ts-node src/cli.ts explain E301 E302

# 7. 导出完整报告（支持 .txt 和 .json）
npx ts-node src/cli.ts export report.txt
npx ts-node src/cli.ts export report.json
```

## 命令一览

| 命令                | 说明                                                                       |
| ------------------- | -------------------------------------------------------------------------- |
| `import <files...>` | 导入 CSV / JSON / JSONL 日志，做字段映射、时区归一、设备别名归并、脏行隔离 |
| `stats`             | 显示已导入报警的设备/报警码/严重度统计和时间范围                           |
| `dedup`             | 按 设备+报警码+时间窗口 去重，保留来源列表                                 |
| `storm`             | 按时间密度聚成报警风暴事件                                                 |
| `associate`         | 基于转移概率、提升度、平均延迟的根因关联分析                               |
| `explain <A> <B>`   | 解释 A→B 关联规则的具体实例和方向性校验                                    |
| `export <output>`   | 导出报告 (.txt 或 .json)                                                   |

## 自定义配置

通过 `-c` / `--config` 指定配置 JSON：

```bash
npx ts-node src/cli.ts -c my-config.json import my-logs.csv
```

可配置项（见 `src/config.ts`）：

- `fieldMappings` — 按文件扩展名定义字段名映射候选列表
- `deviceAliases` — 设备别名到规范名的映射
- `targetTimezone` — 目标时区（如 `Asia/Shanghai`、`+08:00`）
- `dedupWindowMs` — 去重时间窗口（默认 60000ms）
- `stormGapMs` — 风暴间隔阈值（默认 120000ms）
- `associationWindowMs` — 关联分析前后窗口（默认 300000ms）
- `minSupport` / `minConfidence` / `minLift` — 关联规则过滤阈值

## 报告内容

- 设备报警排行
- 报警码排行
- 风暴清单
- 疑似误报（低严重度报警）
- 根因候选（方向安全的关联规则）
- 全部关联规则（含方向性标记）
- 被隔离的坏数据

## 方向性防护

如果报警 A 几乎只在报警 B 后面出现，则 A→B 的关联会被标记为 UNSAFE，防止把结果（A）错排成原因（B）。

## 测试

```bash
npm test
```

覆盖：字段映射、跨时区排序、重复报警合并、风暴边界、关联方向性、坏行隔离。
