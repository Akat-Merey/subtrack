import { config } from "./config.ts";
import { createApp } from "./app.ts";
import { prisma } from "./db.ts";

const app = createApp();

const server = app.listen(config.port, () => {
  console.log(`SubTrack API running on http://localhost:${config.port}`);
});

// Close the database connection cleanly when the server stops.
async function shutdown() {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
