import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/_index.tsx"),
  route("comic/:id", "routes/comic.$id.tsx"),
  route("api/videos/:id/complete", "routes/api.videos.$id.complete.tsx"),
  route("api/videos/:id/vote", "routes/api.videos.$id.vote.tsx"),
] satisfies RouteConfig;
