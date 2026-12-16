import { join, posix, win32 } from 'node:path'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import { FREEHAND_ACP_DIALECT } from '../acp/acp-dialects/freehand-dialect'
import { directoryAccountBinding } from '../acp/launch/acp-account-binding'
import { deliverFreehandInstructions } from '../acp/launch/acp-instructions'
import type { AgentSessionModelOption } from '../../shared/agent-session/options/model-catalog/agent-session-model-option'
import { agentSessionSetupFor } from '../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import { stripAnsiEscapeSequences } from '../../shared/terminal/protocol/escape/ansi-escape-sequences'
import {
  resumeInvocationFromOptions,
  type StructuredAgentSessionHistory
} from '../native-chat/conversation-adoption/structured-agent-cli-conversations'

// Freehand stores sessions under `$FREEHAND_HOME/sessions/<id>/` (default `~/.freehand`);
// Session History does not scan `freehand` rows yet, while `resumeAgents` guards terminal resumes.
const FREEHAND_SESSION_HISTORY: StructuredAgentSessionHistory = {
  rowAgents: [],
  resumeAgents: ['freehand'],
  rowSessionId: (link) => link.handle.nativeId,
  parseResumeArgs: (args) =>
    resumeInvocationFromOptions(args, {
      targetless: ['-c', '--continue'],
      markers: ['--resume']
    })
}

const SLUG_WITH_NAME = /^([^\s()]+)\s+\((.+)\)$/
const TRAILING_PUNCTUATION = /[:.,;]$/

function parseFreehandModelLine(rawLine: string): { id: string; label: string } | null {
  const line = stripAnsiEscapeSequences(rawLine).trim()
  if (!line || line.startsWith('-')) {
    return null
  }
  const match = SLUG_WITH_NAME.exec(line)
  if (match) {
    const id = match[1].trim()
    const label = match[2].trim()
    return id && label && !id.startsWith('-') ? { id, label } : null
  }
  if (/\s/.test(line) || TRAILING_PUNCTUATION.test(line)) {
    return null
  }
  return { id: line, label: line }
}

/** Parses `freehand models` rows (`slug  (Display Name)` or bare `slug`). */
export function parseFreehandModelListing(stdout: string): AgentSessionModelOption[] {
  const models = new Map<string, AgentSessionModelOption>()
  for (const rawLine of stdout.split(/\r?\n/)) {
    const parsed = parseFreehandModelLine(rawLine)
    if (!parsed || models.has(parsed.id)) {
      continue
    }
    models.set(parsed.id, {
      id: parsed.id,
      label: parsed.label,
      isDefault: false,
      efforts: [],
      effortsKnown: false
    })
  }
  return [...models.values()]
}

function resolveFreehandHomeForEnv(
  env: Readonly<Record<string, string>>,
  homePath: string
): string {
  const configured = env.FREEHAND_HOME?.trim()
  return configured ? configured : join(homePath, '.freehand')
}

export function freehandInstallDirectories(
  homePath: string,
  platform: NodeJS.Platform = process.platform
): string[] {
  if (platform === 'win32') {
    return [win32.join(homePath, '.local', 'bin')]
  }
  return [posix.join(homePath, '.local', 'bin'), '/usr/local/bin']
}

export const FREEHAND_LAUNCH_SPEC: AcpLaunchSpec = {
  agent: 'freehand',
  command: 'freehand',
  // Freehand takes per-process overrides (such as --model) BEFORE the `acp` subcommand.
  args: ({ model }) => [...(model ? ['--model', model] : []), 'acp'],
  launchesWithModel: true,
  env: {},
  dialect: FREEHAND_ACP_DIALECT,
  loginCommand: agentSessionSetupFor('freehand')?.loginCommand ?? [],
  account: directoryAccountBinding('FREEHAND_HOME', (homePath) => join(homePath, '.freehand')),
  installDirectories: ({ homePath }) => freehandInstallDirectories(homePath),
  modelDiscovery: {
    kind: 'command',
    args: ['models'],
    parse: parseFreehandModelListing,
    listingNamesConfiguredModel: false
  },
  modelConfigFiles: ({ env, homePath }) => {
    const home = resolveFreehandHomeForEnv(env, homePath)
    return [join(home, 'config.json'), join(home, 'auth.json'), join(home, 'models.json')]
  },
  instructions: deliverFreehandInstructions,
  instructionsInWorkspace: true,
  keepsEverySession: true,
  transcriptImport: null,
  sessionHistory: FREEHAND_SESSION_HISTORY
}
