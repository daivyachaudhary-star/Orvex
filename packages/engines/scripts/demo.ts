import { cafeHourly } from "../src";
import { sampleCafe, scenarios } from "../fixtures/sample-cafe";

const fmt = (r: { p10: number; p50: number; p90: number }) => `${r.p50} (${r.p10} to ${r.p90})`;
for (const sc of Object.values(scenarios)) {
  const r = cafeHourly.simulateCafe(sampleCafe, sc);
  console.log(`\n== ${r.scenarioName}  [engine ${r.engine.id}@${r.engine.version}, ${r.runs} runs, inputs ${r.inputDigest}]`);
  console.log(`weekly operating profit: ${fmt(r.scenario.operatingProfit!)} EUR`);
  if (r.verdict !== "no_change")
    console.log(`change vs today: ${fmt(r.delta.operatingProfit!)} EUR/week, better in ${Math.round(r.delta.operatingProfit!.probabilityPositive * 100)}% of runs -> ${r.verdict}`);
  console.log(`labour share: ${fmt(r.scenario.labourShareOfRevenue!)}`);
  console.log(`top drivers: ${r.drivers.slice(0, 3).map((d) => `${d.key} (swing ${d.swing})`).join(", ")}`);
  for (const w of r.warnings) console.log(`  ! [${w.severity}] ${w.code}: ${w.message}`);
}
