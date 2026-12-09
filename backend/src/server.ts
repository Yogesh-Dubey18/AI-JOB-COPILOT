import "./services/monitoring.service.js";
import { app } from "./app.js";
import { connectDB } from "./config/db.js";
import { env, validateRuntimeEnv } from "./config/env.js";
import { ensureSampleJobs, runJobExpirationBackfill } from "./services/job.service.js";
import { initJobSyncCron } from "./jobs/job-sync.cron.js";

const envCheck = validateRuntimeEnv();
for (const warning of envCheck.warnings) console.warn("Environment warning: " + warning);
if (!envCheck.ok) {
  throw new Error("Invalid production environment: " + envCheck.failures.join(" "));
}

await connectDB();
await ensureSampleJobs();
initJobSyncCron();

// Listen first so the host sees an open port straight away; the migration runs in the background.
app.listen(env.PORT, () => {
  console.log("AI Job Copilot API running on port " + env.PORT);
  void runJobExpirationBackfill().catch((error) => console.error("[Migration] Job expiration backfill failed:", error));
});
