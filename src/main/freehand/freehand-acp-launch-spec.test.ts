import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { acpLaunchSpecFor } from '../acp/launch/acp-launch-registry'
import { AcpAgentError } from '../acp/transport/acp-errors'
import { resumesOwnedSession } from '../ai-vault/structured-sessions/history-row-ownership-lookup'
import { parseResumeInvocations } from '../ai-vault/structured-sessions/resume-invocations'
import type { StructuredProviderSessionOwnership } from '../native-chat/agent-session-wire/host/structured-provider-session-ownership'
import { REGISTERED_STRUCTURED_AGENTS } from '../agent-launch/agent-launch-support-place'
import { structuredAgentRuntimeMetadata } from '../runtime/agent-session/installation/structured-agent-runtime-metadata'
import {
  agentSessionInstallCommand,
  agentSessionSetupFor,
  agentSessionSignInCommand
} from '../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import {
  agentChatPermissionModes,
  chatAsksNoApprovals,
  isNativeChatAgent
} from '../../shared/agent-launch/permissions/agent-chat-permission-support'
import { FREEHAND_ACP_DIALECT } from '../acp/acp-dialects/freehand-dialect'
import {
  FREEHAND_LAUNCH_SPEC,
  freehandInstallDirectories,
  parseFreehandModelListing
} from './freehand-acp-launch-spec'

describe('parseFreehandModelListing', () => {
  it('parses slug-with-name and bare slug lines, strips ANSI, deduplicates, and drops invalid rows', () => {
    const stdout = [
      '\u001b[1mgpt-6.1-sol  (GPT-6.1 Sol)\u001b[0m',
      'gpt-6-astra  (GPT-6 Astra)',
      'gpt-6-astra  (Duplicate)',
      'claude-opus-5-5',
      'Warning: sign in first.',
      'Error:',
      '--flag',
      ''
    ].join('\r\n')

    expect(parseFreehandModelListing(stdout)).toEqual([
      {
        id: 'gpt-6.1-sol',
        label: 'GPT-6.1 Sol',
        isDefault: false,
        efforts: [],
        effortsKnown: false
      },
      {
        id: 'gpt-6-astra',
        label: 'GPT-6 Astra',
        isDefault: false,
        efforts: [],
        effortsKnown: false
      },
      {
        id: 'claude-opus-5-5',
        label: 'claude-opus-5-5',
        isDefault: false,
        efforts: [],
        effortsKnown: false
      }
    ])
  })

  it('returns an empty list for empty or warning-only output', () => {
    expect(parseFreehandModelListing('')).toEqual([])
    expect(parseFreehandModelListing('Not signed in with ChatGPT.\n')).toEqual([])
  })
})

describe('FREEHAND_ACP_DIALECT', () => {
  it('classifies Freehand ACP auth, busy, and wrong-cwd errors', () => {
    const authErr = new AcpAgentError(
      -32000,
      'Authentication required. Run `freehand login` in a terminal first.'
    )
    const busyErr = new AcpAgentError(-32000, 'A prompt is already running in this session.')
    const otherProcErr = new AcpAgentError(
      -32000,
      'Session is running in another Freehand process; the prompt was not sent.'
    )
    const wrongCwdErr = new AcpAgentError(-32602, 'cwd does not match the saved session directory.')
    const unrelatedErr = new AcpAgentError(-32603, 'Freehand could not complete the request.')

    expect(FREEHAND_ACP_DIALECT.authenticationRequired?.(authErr)).toBe(true)
    expect(FREEHAND_ACP_DIALECT.authenticationRequired?.(busyErr)).toBe(false)
    expect(FREEHAND_ACP_DIALECT.promptBusy?.(busyErr)).toBe(true)
    expect(FREEHAND_ACP_DIALECT.promptBusy?.(otherProcErr)).toBe(true)
    expect(FREEHAND_ACP_DIALECT.promptBusy?.(authErr)).toBe(false)
    expect(FREEHAND_ACP_DIALECT.sessionInOtherFolder?.(wrongCwdErr, 's1', '/other')).toBe(true)
    expect(FREEHAND_ACP_DIALECT.sessionInOtherFolder?.(unrelatedErr, 's1', '/other')).toBe(false)
  })
})

describe('FREEHAND_LAUNCH_SPEC', () => {
  it('registers freehand as a structured ACP chat agent with no approval prompts', () => {
    expect(acpLaunchSpecFor('freehand')).toBe(FREEHAND_LAUNCH_SPEC)
    expect(REGISTERED_STRUCTURED_AGENTS).toContain('freehand')
    expect(structuredAgentRuntimeMetadata('freehand')?.definition.agent).toBe('freehand')
    expect(isNativeChatAgent('freehand')).toBe(true)
    expect(agentChatPermissionModes('freehand')).toBeNull()
    expect(chatAsksNoApprovals('freehand')).toBe(true)
  })

  it('places --model before the acp subcommand when launching with a model', () => {
    expect(FREEHAND_LAUNCH_SPEC.args({ fullAccess: false, pluginDirs: [] })).toEqual(['acp'])
    expect(
      FREEHAND_LAUNCH_SPEC.args({ fullAccess: true, pluginDirs: [], model: 'gpt-6-astra' })
    ).toEqual(['--model', 'gpt-6-astra', 'acp'])
  })

  it('uses cross-platform install directories, FREEHAND_HOME config files, and sign-in/install commands', () => {
    expect(freehandInstallDirectories('/home/u', 'linux')).toEqual([
      '/home/u/.local/bin',
      '/usr/local/bin'
    ])
    expect(freehandInstallDirectories('C:\\Users\\u', 'win32')).toEqual([
      'C:\\Users\\u\\.local\\bin'
    ])

    expect(
      FREEHAND_LAUNCH_SPEC.modelConfigFiles?.({
        env: {},
        homePath: '/home/u',
        directory: '/work'
      })
    ).toEqual([
      join('/home/u', '.freehand', 'config.json'),
      join('/home/u', '.freehand', 'auth.json'),
      join('/home/u', '.freehand', 'models.json')
    ])
    expect(
      FREEHAND_LAUNCH_SPEC.modelConfigFiles?.({
        env: { FREEHAND_HOME: '/custom/freehand' },
        homePath: '/home/u',
        directory: '/work'
      })
    ).toEqual([
      join('/custom/freehand', 'config.json'),
      join('/custom/freehand', 'auth.json'),
      join('/custom/freehand', 'models.json')
    ])

    expect(agentSessionSetupFor('freehand')?.loginCommand).toEqual(['freehand', 'login'])
    expect(FREEHAND_LAUNCH_SPEC.loginCommand).toEqual(['freehand', 'login'])
    expect(agentSessionSignInCommand('freehand', { remote: false })).toBe('freehand login')
    expect(agentSessionSignInCommand('freehand', { remote: true })).toBe(
      'freehand login --no-browser'
    )
    expect(agentSessionInstallCommand('freehand', 'linux')).toBe(
      'curl -LsSf https://raw.githubusercontent.com/microsoft/FreeHand/main/install.sh | sh'
    )
  })

  it('guards terminal resume invocations for owned freehand sessions', () => {
    const owned: StructuredProviderSessionOwnership = {
      sessionId: 'chat-1',
      workspaceId: 'wt-1',
      provider: 'freehand',
      providerSessionId: 'sess-1',
      wslDistro: null,
      leaseNeverAcquired: false,
      ownerObservation: {
        claimStatus: 'released',
        handoffStage: null,
        handoffOperationId: null,
        ownerProcess: null,
        reservedSpawnToken: null,
        provenHandleLinkId: null,
        leaseDeadlineAt: 0,
        lastRenewedAt: 0,
        deathEvidence: null,
        unreconciled: false
      },
      role: 'head',
      key: {
        family: 'freehand',
        id: 'sess-1',
        home: { variable: 'FREEHAND_HOME', path: '/home/u/.freehand' }
      }
    }

    const targeted = parseResumeInvocations('freehand --resume sess-1')
    expect(targeted).toHaveLength(1)
    expect(targeted[0]).toMatchObject({ provider: 'freehand', target: 'sess-1' })
    expect(resumesOwnedSession(targeted[0]!, owned)).toBe(true)

    const other = parseResumeInvocations('freehand --resume sess-2')
    expect(other).toHaveLength(1)
    expect(resumesOwnedSession(other[0]!, owned)).toBe(false)

    const targetless = parseResumeInvocations('freehand --continue')
    expect(targetless).toHaveLength(1)
    expect(targetless[0]).toMatchObject({ provider: 'freehand', target: null })
    expect(resumesOwnedSession(targetless[0]!, owned)).toBe(true)

    expect(parseResumeInvocations('freehand acp')).toEqual([])
  })
})
