// @vitest-environment node

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const rootDir = process.cwd();

function readRootFile(relativePath: string): string {
  return fs.readFileSync(path.join(rootDir, relativePath), "utf8");
}

describe("Deployment, documentation, and gitignore configuration", () => {
  it("defines a valid Render Blueprint in render.yaml", () => {
    const content = readRootFile("render.yaml");

    expect(content).toContain("databases:");
    expect(content).toContain("name: focus-app-db");
    expect(content).toContain("services:");
    expect(content).toContain("name: focus-app");
    expect(content).toContain("runtime: node");
    expect(content).toContain("startCommand: npm run start");
    expect(content).toContain("healthCheckPath: /timer");

    expect(content).toContain("npm ci --include=dev");
    expect(content).toContain("npx prisma generate");
    expect(content).toContain("npx prisma migrate deploy");
    expect(content).toContain("npx prisma db seed");
    expect(content).toContain("npm run build");

    expect(content).toContain("key: NODE_ENV");
    expect(content).toContain("value: production");
    expect(content).toContain("key: DATABASE_URL");
    expect(content).toContain("fromDatabase:");
    expect(content).toContain("property: connectionString");
  });

  it("ignores build artifacts, local env files, and caches in .gitignore", () => {
    const content = readRootFile(".gitignore");
    const lines = content.split(/\r?\n/).map((line) => line.trim());

    expect(lines).toContain("node_modules/");
    expect(lines).toContain(".next/");
    expect(lines).toContain("coverage/");
    expect(lines).toContain(".env");
    expect(lines).toContain("*.tsbuildinfo");
  });

  it("provides setup and Render deployment documentation in README.md and .env.example", () => {
    const readme = readRootFile("README.md");
    const envExample = readRootFile(".env.example");

    expect(readme).toContain("DATABASE_URL");
    expect(readme).toContain("render.yaml");
    expect(readme).toContain("npm test");
    expect(readme).toContain("Render");
    expect(envExample).toContain("DATABASE_URL=");
  });
});
