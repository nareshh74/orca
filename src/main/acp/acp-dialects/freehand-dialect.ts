import type { AcpDialect } from './acp-dialect'
import type { AcpAgentError } from '../transport/acp-errors'

const AUTH_REQUIRED =
  /Authentication required\.|freehand login/i
const PROMPT_BUSY =
  /A prompt is already running in this session\.|Session is running in another Freehand process/i
const WRONG_CWD = /cwd does not match the saved session directory\./i

function freehandErrorMessage(error: AcpAgentError): string {
  return error.message ?? ''
}

export const FREEHAND_ACP_DIALECT: AcpDialect = {
  authenticationRequired: (error) =>
    error.code === -32000 && AUTH_REQUIRED.test(freehandErrorMessage(error)),
  promptBusy: (error) =>
    error.code === -32000 && PROMPT_BUSY.test(freehandErrorMessage(error)),
  sessionInOtherFolder: (error) =>
    error.code === -32602 && WRONG_CWD.test(freehandErrorMessage(error))
}
