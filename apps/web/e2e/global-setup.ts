import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { seedTestData, DEFAULT_API_URL, TEST_PASSWORD, TEST_USERS, type AuthResponse } from "./seed";

const API_URL = DEFAULT_API_URL;
const WEB_URL = "http://localhost:3001";
const AUTH_DIR = resolve(process.cwd(), "e2e/.auth");
// CI sets ACCESS_TOKEN_EXPIRY to 24h so serial E2E tests do not outlive their auth state.

async function login(email: string): Promise<AuthResponse> {
  const response = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: TEST_PASSWORD }),
  });
  const body = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new Error(`POST /auth/login for ${email} returned ${response.status}: ${JSON.stringify(body)}`);
  }
  return body as AuthResponse;
}

async function waitForApi(): Promise<void> {
  for (let attempt = 1; attempt <= 10; attempt++) {
    try {
      const response = await fetch(`${API_URL}/health`);
      if (response.ok) return;
    } catch {
      // The API may still be starting.
    }
    if (attempt < 10) await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error(`API server not ready at ${API_URL} — ensure docker-compose up or go run . is running`);
}

export default async function globalSetup(): Promise<void> {
  console.log("[e2e] Running global setup");
  await mkdir(AUTH_DIR, { recursive: true });
  await waitForApi();
  const seedData = await seedTestData(API_URL);
  await writeFile(resolve(AUTH_DIR, "seed-data.json"), JSON.stringify(seedData, null, 2));

  for (const role of Object.keys(TEST_USERS) as (keyof typeof TEST_USERS)[]) {
    const auth = await login(TEST_USERS[role].email);
    await writeFile(
      resolve(AUTH_DIR, `${role}.json`),
      JSON.stringify({
        cookies: [],
        origins: [{
          origin: WEB_URL,
          localStorage: [
            { name: "hris_access_token", value: auth.access_token },
            { name: "hris_refresh_token", value: auth.refresh_token },
            { name: "hris_user", value: JSON.stringify(auth.user) },
          ],
        }],
      }, null, 2),
    );
    console.log(`[e2e] Auth state saved: ${role}`);
  }
  console.log("[e2e] Global setup complete");
}
