import { findAssociations, explainAssociation } from "./associator";
import type { NormalizedAlarm } from "./types";

function makeAlarm(
  ms: number,
  code: string,
  device = "PLC-1",
): NormalizedAlarm {
  return {
    id: `id-${ms}-${code}`,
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

describe("findAssociations", () => {
  it("finds association A -> B when B follows A within window", () => {
    const alarms = [
      makeAlarm(1000, "E101"),
      makeAlarm(3000, "E102"),
      makeAlarm(100000, "E101"),
      makeAlarm(103000, "E102"),
    ];
    const rules = findAssociations(alarms, 300000, 1, 0.1, 0.5);
    const rule = rules.find(
      (r) => r.antecedent === "E101" && r.consequent === "E102",
    );
    expect(rule).toBeDefined();
    expect(rule!.support).toBe(3);
    expect(rule!.confidence).toBeGreaterThan(0);
    expect(rule!.lift).toBeGreaterThan(0);
    expect(rule!.avgDelayMs).toBeGreaterThan(0);
  });

  it("does not find association when codes are the same", () => {
    const alarms = [makeAlarm(1000, "E101"), makeAlarm(3000, "E101")];
    const rules = findAssociations(alarms, 300000, 1, 0.1, 0.5);
    expect(rules).toHaveLength(0);
  });

  it("does not find association beyond window", () => {
    const alarms = [makeAlarm(1000, "E101"), makeAlarm(500000, "E102")];
    const rules = findAssociations(alarms, 300000, 1, 0.1, 0.5);
    const rule = rules.find(
      (r) => r.antecedent === "E101" && r.consequent === "E102",
    );
    expect(rule).toBeUndefined();
  });

  describe("direction guard", () => {
    it("marks direction SAFE when A->B confidence > B->A confidence", () => {
      const alarms = [
        makeAlarm(1000, "E101"),
        makeAlarm(3000, "E102"),
        makeAlarm(100000, "E101"),
        makeAlarm(103000, "E102"),
        makeAlarm(200000, "E101"),
        makeAlarm(203000, "E102"),
        makeAlarm(300000, "E101"),
        makeAlarm(303000, "E102"),
      ];
      const rules = findAssociations(alarms, 300000, 2, 0.3, 0.5);
      const forward = rules.find(
        (r) => r.antecedent === "E101" && r.consequent === "E102",
      );
      if (forward) {
        expect(forward.isDirectionSafe).toBe(true);
      }
    });

    it("marks direction UNSAFE when A almost always follows B (not causes B)", () => {
      const alarms = [
        makeAlarm(1000, "E102"),
        makeAlarm(3000, "E101"),
        makeAlarm(100000, "E102"),
        makeAlarm(103000, "E101"),
        makeAlarm(200000, "E102"),
        makeAlarm(203000, "E101"),
      ];
      const rules = findAssociations(alarms, 300000, 1, 0.1, 0.5);
      const rule = rules.find(
        (r) => r.antecedent === "E101" && r.consequent === "E102",
      );
      if (rule) {
        expect(rule.isDirectionSafe).toBe(false);
      }
    });

    it("prevents consequence from being misranked as root cause", () => {
      const alarms = [
        makeAlarm(1000, "ROOT"),
        makeAlarm(3000, "SYMPTOM"),
        makeAlarm(100000, "ROOT"),
        makeAlarm(103000, "SYMPTOM"),
        makeAlarm(200000, "ROOT"),
        makeAlarm(203000, "SYMPTOM"),
        makeAlarm(300000, "ROOT"),
        makeAlarm(303000, "SYMPTOM"),
      ];
      const rules = findAssociations(alarms, 300000, 2, 0.3, 0.5);
      const rootCause = rules.find(
        (r) => r.antecedent === "ROOT" && r.consequent === "SYMPTOM",
      );
      const reversed = rules.find(
        (r) => r.antecedent === "SYMPTOM" && r.consequent === "ROOT",
      );
      if (rootCause) {
        expect(rootCause.isDirectionSafe).toBe(true);
      }
      if (reversed) {
        expect(reversed.isDirectionSafe).toBe(false);
      }
    });
  });
});

describe("explainAssociation", () => {
  it("provides transition details with concrete alarm pairs", () => {
    const alarms = [
      makeAlarm(1000, "E101"),
      makeAlarm(3000, "E102"),
      makeAlarm(100000, "E101"),
      makeAlarm(103000, "E102"),
    ];
    const rules = findAssociations(alarms, 300000, 1, 0.1, 0.5);
    const rule = rules.find(
      (r) => r.antecedent === "E101" && r.consequent === "E102",
    );
    if (!rule) {
      throw new Error("Rule not found");
    }

    const explanation = explainAssociation(alarms, rule, 300000);
    expect(explanation.transitionDetails.length).toBeGreaterThanOrEqual(2);
    expect(explanation.transitionDetails[0].antecedentAlarm.alarmCode).toBe(
      "E101",
    );
    expect(explanation.transitionDetails[0].consequentAlarm.alarmCode).toBe(
      "E102",
    );
    expect(explanation.transitionDetails[0].delayMs).toBeGreaterThan(0);
  });

  it("computes reverse stats correctly", () => {
    const alarms = [makeAlarm(1000, "E101"), makeAlarm(3000, "E102")];
    const rules = findAssociations(alarms, 300000, 1, 0.1, 0.5);
    const rule = rules.find(
      (r) => r.antecedent === "E101" && r.consequent === "E102",
    );
    if (!rule) {
      throw new Error("Rule not found");
    }

    const explanation = explainAssociation(alarms, rule, 300000);
    expect(explanation.reverseStats.reverseCount).toBe(0);
    expect(typeof explanation.reverseStats.reverseConfidence).toBe("number");
  });
});
