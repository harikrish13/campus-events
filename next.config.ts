import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components is off so authenticated routes can use
  // `export const dynamic = "force-dynamic"` as architecture.md §4.8 specifies
  // (with Cache Components on, Next.js requires removing that config).
  // partialPrefetching (prerendered-shell prefetching) is left off with it.
  cacheComponents: false,

  // Next.js 16 writes/rewrites an AGENTS.md block on `next dev` and injects
  // upgrade reminders for AI agents. This repo's agent instructions are
  // CLAUDE.md (and a hand-written AGENTS.md later); dependency upgrades are
  // decided by Hari (CLAUDE.md rule 14), so both are disabled.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // Flyer uploads go through a Server Action (FR-13: up to 5 MB + the form fields).
    // The default is 1 MB. The action re-checks size and file signature itself.
    serverActions: {
      bodySizeLimit: "6mb",
    },
  },

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
