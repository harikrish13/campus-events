import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// T-DEP-03 (M1-08, D-036): demo accounts live on a reserved, mail-less domain that is
// mapped to UNC Charlotte by seed.sql ONLY. If the mapping ever reached a migration, every
// environment (incl. the deployed one) would accept signups for it; if a demo account used a
// real university domain, whoever controls that mailbox could recover the account.
const root = process.cwd();
const migrationsDir = join(root, "supabase", "migrations");
const seed = readFileSync(join(root, "supabase", "seed.sql"), "utf8");
const DEMO_DOMAIN = "charlotte-demo.example";

describe("T-DEP-03: demo identities", () => {
  const migrations = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql"));

  it("finds the migrations to scan", () => {
    expect(migrations.length).toBeGreaterThan(0);
  });

  it.each(migrations)("migration %s does not mention the demo domain", (file) => {
    const sql = readFileSync(join(migrationsDir, file), "utf8").toLowerCase();
    expect(sql).not.toContain(DEMO_DOMAIN);
  });

  it("seed.sql maps the demo domain (positive control)", () => {
    expect(seed).toMatch(/'charlotte-demo\.example'/);
  });

  // Accounts are SQL string literals ('name@domain'); comments may name the domains.
  const realMailbox = /'[^'\s]*@(charlotte|uncc)\.edu'/i;

  it("detects a real mailbox literal (self-check of the pattern)", () => {
    expect("('x', 'cp-demo-admin@charlotte.edu', 'Sam')").toMatch(realMailbox);
    expect("('x', 'someone@UNCC.EDU', 'Sam')").toMatch(realMailbox);
  });

  it("no seeded account uses a real UNC Charlotte mailbox", () => {
    expect(seed).not.toMatch(realMailbox);
  });
});
