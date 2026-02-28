import { defineConfig } from "@trigger.dev/sdk/v3";
import { ffmpeg } from "@trigger.dev/build/extensions/core";

export default defineConfig({
  project: "proj_fyhuuthgwmchsvghgbow",
  runtime: "node",
  logLevel: "log",
  maxDuration: 300,
  dirs: ["./trigger"],
  build: {
    extensions: [ffmpeg()],
    external: ["fluent-ffmpeg"],
  },
});
