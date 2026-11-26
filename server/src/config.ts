import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}. Copy server/.env.example to server/.env.`);
  }
  return value;
}

export const config = {
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),
  port: Number(process.env.PORT ?? 4000),
  clientOrigin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173",
  // All "today", "this month" and class times are calculated in the studio's time zone.
  timeZone: process.env.STUDIO_TIME_ZONE ?? "Asia/Almaty",
  isProduction: process.env.NODE_ENV === "production",
  // When a pass is shown as "ending soon".
  warnSessionsLeft: 1,
  warnDaysLeft: 3,
  // Optional. A bot token from @BotFather connects the Telegram channel of the inbox.
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN?.trim() || null,
};
