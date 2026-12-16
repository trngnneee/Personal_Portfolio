// Vercel entrypoint. Serves the tsc output (dist/), so Vercel never type-checks src/ with its own
// compiler settings. Requires `npm run build -w shared && npm run build -w backend` first.
// Render/local keep using dist/src/index.js (npm start).
import express from "express";
import { createApp } from "./dist/src/app.js";
import { createContext } from "./dist/src/context.factory.js";
import { loadEnv } from "./dist/src/env.js";

let ready;
const app = express();
app.disable("x-powered-by");

// Migrations + DB pool run once per instance, on the first request; a failed init retries on the next.
app.use((req, res, next) => {
  ready ??= createContext(loadEnv()).then(createApp);
  ready.then(
    (inner) => inner(req, res, next),
    (err) => {
      ready = undefined;
      next(err);
    },
  );
});

export default app;
