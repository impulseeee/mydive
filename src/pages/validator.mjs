// MCP's default AJV provider generates JavaScript. The browser bundle uses
// the SDK's CSP-compatible interpreter instead.
export { CfWorkerJsonSchemaValidator as AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/cfworker'
