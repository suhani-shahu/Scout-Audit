import { runUnattended, runWorkflow } from "./workflow.js";
try {
  const target = process.argv[2] ?? ".";
  if (process.argv.includes("--unattended")) await runUnattended(target);
  else {
    const result = await runWorkflow(target, "runs", process.argv.includes("--resume"));
    console.log(JSON.stringify(result, null, 2));
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
