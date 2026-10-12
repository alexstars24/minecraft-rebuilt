require("./browser-policy.cjs")();
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const scripts = [
  "input-check.cjs",
  "tree-check.cjs",
  "gameplay-check.cjs",
  "container-check.cjs",
  "camera-check.cjs",
  "visual-check.cjs",
  "farming-check.cjs",
  "menu-survival-check.cjs",
  "vegetation-check.cjs",
  "atmosphere-check.cjs",
  "entity-check.cjs",
];
const report = { started: new Date().toISOString(), unitTests: null, runs: [] };
const iterations = Number(process.argv[2] || 2);
const requested = process.argv.slice(3);
const selected = requested.length ? requested : scripts;
const reportPath = requested.length
  ? "tests/results/refinement-audit-results.json"
  : "tests/results/bug-audit-results.json";
function run(args) {
  return new Promise((resolve) => {
    const started = Date.now(),
      child = spawn(process.execPath, args, {
        stdio: ["ignore", "pipe", "pipe"],
      });
    let stdout = "",
      stderr = "";
    child.stdout.on("data", (b) => (stdout += b));
    child.stderr.on("data", (b) => (stderr += b));
    child.on("error", (e) => {
      stderr += e.message;
    });
    child.on("close", (code) =>
      resolve({
        code,
        seconds: +((Date.now() - started) / 1000).toFixed(1),
        stdout,
        stderr,
      }),
    );
  });
}
(async () => {
  if (!selected.every((s) => scripts.includes(s)))
    throw new Error(
      "Select registered gameplay scripts by their complete filename.",
    );
  report.scripts = selected;
  const tests = fs
    .readdirSync("tests")
    .filter((f) => f.endsWith(".test.mjs"))
    .map((f) => path.join("tests", f));
  report.unitTests = await run(["--test", ...tests]);
  console.log("Engine tests", report.unitTests.code === 0 ? "PASS" : "FAIL");
  if (report.unitTests.code !== 0)
    throw new Error(report.unitTests.stdout + report.unitTests.stderr);
  for (let pass = 1; pass <= iterations; pass++)
    for (const script of selected) {
      console.log("Checking", script, "pass", pass + "/" + iterations);
      const result = await run([path.join("scripts", script)]);
      report.runs.push({ script, pass, ...result });
      fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
      console.log(
        result.code === 0 ? "PASS" : "FAIL",
        script,
        result.seconds + "s",
      );
      if (result.code !== 0) throw new Error(result.stdout + result.stderr);
    }
  report.finalUnitTests = await run(["--test", ...tests]);
  if (report.finalUnitTests.code !== 0)
    throw new Error(
      report.finalUnitTests.stdout + report.finalUnitTests.stderr,
    );
  report.finished = new Date().toISOString();
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(
    "Completed",
    report.runs.length,
    "isolated gameplay checks; all passed.",
  );
})().catch((e) => {
  console.error(e.message);
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  process.exitCode = 1;
});
