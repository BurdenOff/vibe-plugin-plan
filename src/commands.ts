/**
 * Plugin CLI — `vibe plan ...` verbs.
 *
 * Talks to the agent's REST API (`/api/profiles/<profile>/plan/*`) through
 * the plugin SDK's agent client (BOFF-33909). The commands used to call
 * http://localhost:3005 with VIBE_AGENT_API_KEY, which the agent never sets,
 * and read the answer without checking its status, so `vibe plan providers`
 * crashed with "{} is not iterable" on the agent's 401. Now every command
 * takes `--agent-url`, uses the key the agent CLI hands to plugin commands,
 * and its errors say what to do next. Uses the SDK's `runMultimode` helper
 * for JSON/plain/interactive output.
 */

import type { Command } from "commander";

import {
  runMultimode,
  pickOutputMode,
  maybePrintJson,
  redact,
  type HostServices,
  type OutputFlags,
} from "@vibecontrols/plugin-sdk";
import {
  agentRequest,
  agentRequestNoContent,
  resolveAgentTarget,
  type TargetFlags,
} from "@vibecontrols/plugin-sdk/agent-client";

import type { PlanSession } from "./types.js";

const PLUGIN_PACKAGE = "@vibecontrols/vibe-plugin-plan";

const AGENT_URL_FLAG = "--agent-url <url>";
const AGENT_URL_HELP =
  "Agent to talk to (default: the agent this CLI targets, else http://localhost:3005)";

interface ProviderEntry {
  name: string;
  isDefault: boolean;
  capabilities: unknown;
}

/** One GET to the agent's plan API for a CLI command. */
export async function planGet<T>(
  host: HostServices | undefined,
  flags: TargetFlags,
  path: string,
  fetchImpl?: typeof fetch,
): Promise<T> {
  const target = await resolveAgentTarget(flags, host);
  return agentRequest<T>(target, "GET", `/plan${path}`, undefined, {
    pluginPackage: PLUGIN_PACKAGE,
    fetchImpl,
  });
}

/** End a plan session; the agent answers 204 No Content. */
export async function planEnd(
  host: HostServices | undefined,
  flags: TargetFlags,
  sessionId: string,
  fetchImpl?: typeof fetch,
): Promise<void> {
  const target = await resolveAgentTarget(flags, host);
  await agentRequestNoContent(
    target,
    "DELETE",
    `/plan/sessions/${encodeURIComponent(sessionId)}`,
    undefined,
    { pluginPackage: PLUGIN_PACKAGE, fetchImpl },
  );
}

export function registerPlanCommands(
  program: Command,
  host?: HostServices,
): void {
  const cmd = program.command("plan").description("Plan orchestration");

  cmd
    .command("providers")
    .description("List registered plan providers")
    .option("--json", "Emit JSON")
    .option("--plain", "Force plain text output")
    .option(AGENT_URL_FLAG, AGENT_URL_HELP)
    .action(async (opts: OutputFlags & TargetFlags) => {
      await runMultimode<ProviderEntry[]>({
        mode: pickOutputMode(opts),
        fetchData: () => planGet<ProviderEntry[]>(host, opts, "/providers"),
        plain: (data) => {
          if (data.length === 0) {
            process.stdout.write(
              "No plan provider is registered. Install one with `vibe plugin install @vibecontrols/vibe-plugin-plan-plannotator`.\n",
            );
            return;
          }
          for (const entry of data) {
            const marker = entry.isDefault ? "*" : " ";
            process.stdout.write(`${marker} ${entry.name}\n`);
          }
        },
        interactive: async (data) => {
          process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
        },
        json: (data) => redact(data),
      });
    });

  cmd
    .command("list")
    .description("List plan sessions")
    .option("--provider <name>", "Filter by provider")
    .option("--status <status>", "Filter by status")
    .option("--project <id>", "Filter by project id")
    .option("--limit <n>", "Limit results")
    .option("--json", "Emit JSON")
    .option("--plain", "Force plain text output")
    .option(AGENT_URL_FLAG, AGENT_URL_HELP)
    .action(
      async (
        opts: {
          provider?: string;
          status?: string;
          project?: string;
          limit?: string;
        } & OutputFlags &
          TargetFlags,
      ) => {
        const params = new URLSearchParams();
        if (opts.provider) params.set("provider", opts.provider);
        if (opts.status) params.set("status", opts.status);
        if (opts.project) params.set("projectId", opts.project);
        if (opts.limit) params.set("limit", opts.limit);
        const suffix = params.toString() ? `?${params.toString()}` : "";

        await runMultimode<PlanSession[]>({
          mode: pickOutputMode(opts),
          fetchData: () =>
            planGet<PlanSession[]>(host, opts, `/sessions${suffix}`),
          plain: (data) => {
            if (data.length === 0) {
              process.stdout.write("No plan sessions.\n");
              return;
            }
            for (const session of data) {
              process.stdout.write(
                `${session.id}\t${session.status}\t${session.providerName}\t${session.mode}\t${session.projectId}\n`,
              );
            }
          },
          interactive: async (data) => {
            process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
          },
          json: (data) => redact(data),
        });
      },
    );

  cmd
    .command("status <session-id>")
    .description("Show status for a plan session")
    .option("--json", "Emit JSON")
    .option(AGENT_URL_FLAG, AGENT_URL_HELP)
    .action(async (sessionId: string, opts: OutputFlags & TargetFlags) => {
      const data = await planGet<PlanSession>(
        host,
        opts,
        `/sessions/${encodeURIComponent(sessionId)}`,
      );
      if (maybePrintJson(opts, redact(data))) return;
      process.stdout.write(`${JSON.stringify(redact(data), null, 2)}\n`);
    });

  cmd
    .command("end <session-id>")
    .description("End a plan session")
    .option("--json", "Emit JSON")
    .option(AGENT_URL_FLAG, AGENT_URL_HELP)
    .action(async (sessionId: string, opts: OutputFlags & TargetFlags) => {
      await planEnd(host, opts, sessionId);
      if (maybePrintJson(opts, { ok: true, id: sessionId })) return;
      process.stdout.write(`Ended plan session ${sessionId}.\n`);
    });
}
