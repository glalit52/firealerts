import { defineRailway, project, service } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "fire-sense";
export default defineRailway(() => {
  const fireSense = service("fire-sense", {
    build: { buildEnvironment: "V3", builder: "DOCKERFILE", dockerfilePath: "Dockerfile", watchPatterns: ["frontend/**", "backend/firealerts/**", "backend/requirements.txt", "backend/alembic.ini", "Dockerfile"] },
    healthcheck: "/api/health",
    healthcheckTimeout: 120,
    preDeploy: "python -m firealerts.cli migrate",
    replicas: { "iad": 1 },
  });

  return project("fire-sense", {
    variables: { managed: false },
    resources: [fireSense],
  });
});
