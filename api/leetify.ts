// Vercel function: Nick's CS2 stats from Leetify. The key comes from the project settings
// (LEETIFY_API_KEY).
import { leetifyResponse } from '../src/stats/leetify-server.js';

export function GET(): Promise<Response> {
  return leetifyResponse(process.env.LEETIFY_API_KEY);
}
