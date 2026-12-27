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

    // Auth, email (Gmail REST API + SMTP), and anti-bot environment keys declared without hardcoded secrets
    expect(content).toContain("key: AUTH_JWT_SECRET");
    expect(content).toContain("key: ADMIN_USERNAME");
    expect(content).toContain("key: ADMIN_PASSWORD");
    expect(content).toContain("key: GMAIL_CLIENT_ID");
    expect(content).toContain("key: GMAIL_CLIENT_SECRET");
    expect(content).toContain("key: GMAIL_REFRESH_TOKEN");
    expect(content).toContain("key: GMAIL_FROM");
    expect(content).not.toContain("RESEND_API_KEY");
    expect(content).not.toContain("RESEND_FROM");
    expect(content).toContain("key: SMTP_PASS");
    expect(content).toContain("key: TURNSTILE_SECRET_KEY");
  });

  it("ignores build artifacts, local env/key files, and caches in .gitignore", () => {
    const content = readRootFile(".gitignore");
    const lines = content.split(/\r?\n/).map((line) => line.trim());

    expect(lines).toContain("node_modules/");
    expect(lines).toContain(".next/");
    expect(lines).toContain("coverage/");
    expect(lines).toContain(".env");
    expect(lines).toContain(".env.*");
    expect(lines).toContain("!.env.example");
    expect(lines).toContain("*.pem");
    expect(lines).toContain("*.key");
    expect(lines).toContain("*.p12");
    expect(lines).toContain("*.crt");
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
    expect(envExample).toContain("AUTH_JWT_SECRET=");
    expect(envExample).toContain("ADMIN_USERNAME=");
    expect(envExample).toContain('ADMIN_PASSWORD=""');
    expect(envExample).toContain('GMAIL_CLIENT_ID=""');
    expect(envExample).toContain('GMAIL_CLIENT_SECRET=""');
    expect(envExample).toContain('GMAIL_REFRESH_TOKEN=""');
    expect(envExample).toContain('GMAIL_FROM=""');
    expect(envExample).not.toContain("RESEND_API_KEY");
    expect(envExample).not.toContain("RESEND_FROM");
    expect(envExample).toContain('SMTP_PASS=""');
    expect(envExample).toContain('TURNSTILE_SECRET_KEY=""');
  });
});
