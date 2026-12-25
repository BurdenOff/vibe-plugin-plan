/**
 * BOFF-33909: `vibe plan` reaches the agent it is pointed at, with that
 * agent's key, on the profile-scoped path, checks the answer's status (a
 * 401 used to crash with "{} is not iterable"), and ends a session whose
 * DELETE answers 204 No Content.
 */
import { describe, expect, it, mock } from "bun:test";

import { Command } from "commander";
import type { HostServices } from "@vibecontrols/plugin-sdk";

import { planEnd, planGet, registerPlanCommands } from "../commands.js";

interface Seen {
  url: string;
  init: RequestInit;
}

function recorder(
  status: number,
  body: string,
): { fetchImpl: typeof fetch; seen: Seen[] } {
  const seen: Seen[] = [];
  const fetchImpl = mock((url: string, init: RequestInit) => {
    seen.push({ url, init });
    return Promise.resolve(
      new Response(status === 204 ? null : body, { status }),
    );
  }) as unknown as typeof fetch;
  return { fetchImpl, seen };
}

// Only the two host services the agent client reads.
const host = {
  getAgentBaseUrl: () => "http://localhost:3205",
  getConfig: async (key: string) =>
    key === "static-api-key:http://localhost:3205" ? "key-3205" : undefined,
} as unknown as HostServices;

async function withCleanEnv(fn: () => Promise<void>): Promise<void> {
  const env = process.env;
  process.env = { ...env };
  for (const k of [
    "AGENT_API_KEY",
    "X_AGENT_API_KEY",
    "AGENT_BASE_URL",
    "AGENT_URL",
    "VIBE_AGENT_URL",
    "VIBECONTROLS_PROFILE",
  ]) {
    delete process.env[k];
  }
  try {
    await fn();
  } finally {
    process.env = env;
  }
}

describe("planGet", () => {
  it("uses the host's agent and its key on the profile path", async () => {
    await withCleanEnv(async () => {
      const { fetchImpl, seen } = recorder(
        200,
        '[{"name":"plannotator","isDefault":true,"capabilities":null}]',
      );
      const data = await planGet<Array<{ name: string }>>(
        host,
        {},
        "/providers",
        fetchImpl,
      );
      expect(data[0]?.name).toBe("plannotator");
      expect(seen[0]?.url).toBe(
        "http://localhost:3205/api/profiles/default/plan/providers",
      );
      expect(seen[0]?.init.headers).toEqual({ "x-agent-api-key": "key-3205" });
    });
  });

  it("says how to sign in instead of crashing on a 401", async () => {
    const { fetchImpl } = recorder(401, "{}");
    await expect(planGet(host, {}, "/providers", fetchImpl)).rejects.toThrow(
      "vibe key show --show-secret",
    );
  });

  it("says how to install the plugin when the agent has no plan route", async () => {
    const { fetchImpl } = recorder(404, "");
    await expect(planGet(host, {}, "/providers", fetchImpl)).rejects.toThrow(
      "vibe plugin install @vibecontrols/vibe-plugin-plan",
    );
  });

  it("shows the plugin's own 404 for an unknown session", async () => {
    const { fetchImpl } = recorder(
      404,
      '{"error":"Plan session \'s1\' not found","code":"SESSION_NOT_FOUND"}',
    );
    await expect(planGet(host, {}, "/sessions/s1", fetchImpl)).rejects.toThrow(
      "Plan session 's1' not found",
    );
  });
});

describe("planEnd", () => {
  it("accepts the agent's 204 and encodes the id", async () => {
    await withCleanEnv(async () => {
      const { fetchImpl, seen } = recorder(204, "");
      await planEnd(
        host,
        { agentUrl: "http://localhost:3305" },
        "a/b",
        fetchImpl,
      );
      expect(seen[0]?.url).toBe(
        "http://localhost:3305/api/profiles/default/plan/sessions/a%2Fb",
      );
      expect(seen[0]?.init.method).toBe("DELETE");
    });
  });

  it("reports an unknown session", async () => {
    const { fetchImpl } = recorder(
      404,
      '{"error":"Plan session \'x\' not found"}',
    );
    await expect(planEnd(host, {}, "x", fetchImpl)).rejects.toThrow(
      "Plan session 'x' not found",
    );
  });
});

describe("vibe plan commands", () => {
  it("every command accepts --agent-url", () => {
    const program = new Command();
    registerPlanCommands(program, host);
    const plan = program.commands.find((c) => c.name() === "plan");
    const names = plan?.commands.map((c) => c.name()) ?? [];
    expect(names).toEqual(["providers", "list", "status", "end"]);
    for (const sub of plan?.commands ?? []) {
      expect(sub.options.map((o) => o.long)).toContain("--agent-url");
    }
  });
});
