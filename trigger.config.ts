import { defineConfig } from "@trigger.dev/sdk/v3";

export default defineConfig({
  project: "proj_fyhuuthgwmchsvghgbow",
  runtime: "node",
  logLevel: "log",
  maxDuration: 300,
  dirs: ["./trigger"],
  build: {
    extensions: [],
  },
});
