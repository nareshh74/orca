import { isPrintModeHeadlessOneShotCommand } from './print-mode-headless-command'

const FREEHAND_NON_INTERACTIVE_SUBCOMMANDS = new Set([
  'acp',
  'check',
  'doctor',
  'gc',
  'login',
  'logout',
  'mcp',
  'models',
  'sessions',
  'skills',
  'stats',
  'status',
  'trace',
  'update',
  'web'
])

// Freehand runs headless via `-p`/`--print` or management/server subcommands (`acp`, `web`, `login`, ...).
export function isFreehandHeadlessOneShotCommand(tokens: readonly string[]): boolean {
  if (isPrintModeHeadlessOneShotCommand(tokens)) {
    return true
  }
  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (token === '--') {
      return false
    }
    if (token.startsWith('-')) {
      continue
    }
    return FREEHAND_NON_INTERACTIVE_SUBCOMMANDS.has(token)
  }
  return false
}
