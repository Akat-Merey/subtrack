// Vercel entry point: the whole Express API runs as one serverless function.
// `npm --prefix server run build` compiles the server to server/dist before this is bundled.
import { createApp } from "../server/dist/src/app.js";

export default createApp();
