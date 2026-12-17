// Vercel function: every path is rewritten here (vercel.json). It serves the built HTTP entry (`npm run build` first).
import { createHttpHandler } from "../dist/http.js";

// The Lookout sign-in for Claude, ChatGPT and other apps: vercel.json sends /.well-known/oauth-* and /oauth/* to the
// Lookout API, which runs the OAuth server for this host.
const handle = createHttpHandler({ baseUrl: process.env.LOOKOUT_API_URL, resourceMetadataUrl: "https://mcp.lookoutstats.com/.well-known/oauth-protected-resource" });

export const GET = (request) => handle(request);
export const POST = (request) => handle(request);
export const OPTIONS = (request) => handle(request);
export const DELETE = (request) => handle(request);
