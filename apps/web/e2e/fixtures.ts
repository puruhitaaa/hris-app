import { test as base, expect } from "@playwright/test";
import { getSeedData, type SeedData } from "./seed";

type Fixtures = {
  apiURL: string;
  seedData: SeedData;
  adminToken: string;
  hrToken: string;
  managerToken: string;
  employeeToken: string;
};

export const test = base.extend<Fixtures>({
  apiURL: async ({}, use) => use("http://localhost:8080"),
  seedData: async ({}, use) => use(await getSeedData()),
  adminToken: async ({ seedData }, use) => use(seedData.admin.token),
  hrToken: async ({ seedData }, use) => use(seedData.hr.token),
  managerToken: async ({ seedData }, use) => use(seedData.manager.token),
  employeeToken: async ({ seedData }, use) => use(seedData.employee.token),
});

export { expect };
