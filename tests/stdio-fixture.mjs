import { toolbox } from '../server/mcp.mjs'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
await toolbox().connect(new StdioServerTransport())
