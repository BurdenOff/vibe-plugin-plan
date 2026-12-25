# @vibecontrols/vibe-plugin-plan

Plan orchestration meta-plugin for the [VibeControls](https://vibecontrols.com)
agent. Owns the `PlanProvider` contract and the `/api/plan/*` REST surface;
dispatches plan sessions to a registered provider (e.g.
[`@vibecontrols/vibe-plugin-plan-plannotator`](https://github.com/BurdenOff/vibe-plugin-plan-plannotator)).

## Install

```bash
vibe plugin install @vibecontrols/vibe-plugin-plan
vibe plugin install @vibecontrols/vibe-plugin-plan-plannotator
```

## REST API

All routes are mounted under `/api/plan` on the agent.

| Method   | Path                            | Description                                                         |
| -------- | ------------------------------- | ------------------------------------------------------------------- |
| `GET`    | `/health`                       | Provider count + active session count                               |
| `GET`    | `/providers`                    | List registered providers with capabilities                         |
| `GET`    | `/providers/:name/capabilities` | Capabilities for a specific provider                                |
| `POST`   | `/sessions`                     | Start a plan session via the chosen provider                        |
| `GET`    | `/sessions`                     | List sessions (filters: `status`, `projectId`, `provider`, `limit`) |
| `GET`    | `/sessions/:id`                 | Read a session — refreshes from the provider if still active        |
| `POST`   | `/sessions/:id/feedback`        | Submit approve/deny feedback with optional annotations              |
| `DELETE` | `/sessions/:id`                 | End a session                                                       |

`POST /sessions` body:

```json
{
  "provider": "plannotator",
  "projectId": "vibe-abc123",
  "mode": "plan",
  "prompt": "## Plan\n- step 1\n- step 2",
  "agent": "claude-code"
}
```

## CLI

```bash
vibe plan providers           # list providers
vibe plan list                # list sessions
vibe plan status <id>         # show one session
vibe plan end <id>            # end a session
```

Every command talks to the agent this CLI targets (the default profile's agent, else `http://localhost:3005`) with the key the agent CLI hands to plugin commands. To reach another local agent, pass `--agent-url http://localhost:<port>` (`vibe list` shows the ports) or set `AGENT_BASE_URL`. `AGENT_API_KEY` (or the older `VIBE_AGENT_API_KEY`) overrides the key and is never sent to an agent on another machine unless `VIBECONTROLS_SEND_API_KEY_TO_REMOTE=1` is set. `--json` prints machine-readable output. When the agent refuses the key, has not loaded this plugin or does not answer, the error says what to do next.

## Writing a provider

Implement the `PlanProvider` interface from this package and register it
in your plugin's `onServerStart`:

```ts
import type { PlanProvider } from "@vibecontrols/vibe-plugin-plan";

const provider: PlanProvider = { /* ... */ };

async onServerStart(_app, host) {
  host.serviceRegistry?.registerProvider?.("plan", provider, "my-provider");
}
```

The meta plugin's routes will resolve your provider by name (`body.provider`)
or pick the default-registered one.

## Development

```bash
bun install
bun run sanity   # lint, type:check, test, build
```

<!-- VIBECONTROLS_OSS_FOOTER_START -->

---

## About VibeControls

**VibeControls** is the agentic engineering mission control for AI-native teams. Vibe-plugins extend the VibeControls agent with new providers, tools, sessions, tunnels, storage backends, and security stages.

- Website: <https://vibecontrols.com>
- Documentation: <https://docs.vibecontrols.com>
- Plugin SDK: <https://github.com/BurdenOff/vibecontrols-plugin-sdk>
- All plugins: <https://github.com/BurdenOff?q=vibe-plugin-&type=all>

## License

Released under the [MIT License](./LICENSE).

Copyright (c) 2026 Burdenoff Consultancy Services Private Limited, Algoshred Technologies Private Limited, and all its sister companies.

Maintainer: **Vignesh T.V** — <https://github.com/tvvignesh>

**Note**: this plugin is open source under MIT. The `@vibecontrols/agent` runtime that loads and orchestrates plugins is **closed source** and proprietary to Burdenoff Consultancy Services Pvt. Ltd. If you want a fully self-hostable agent, please open an issue or contact the maintainer.

<!-- VIBECONTROLS_OSS_FOOTER_END -->
