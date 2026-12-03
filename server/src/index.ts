import { config } from "./config.ts";
import { createApp } from "./app.ts";
import { prisma } from "./db.ts";
import { startTelegram, stopTelegram } from "./services/telegramRunner.ts";
import { startJobs, stopJobs } from "./services/jobs.ts";

const app = createApp();

const server = app.listen(config.port, (error?: Error) => {
  // Express 5 passes startup errors (e.g. the port is taken) to this callback.
  if (error) {
    console.error(`Could not start the API on port ${config.port}: ${error.message}`);
    process.exit(1);
  }
  console.log(`SubTrack API running on http://localhost:${config.port}`);
  void startTelegram();
  if (config.jobsEnabled) startJobs();
});

// Close the database connection cleanly when the server stops.
async function shutdown() {
  stopTelegram();
  stopJobs();
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
