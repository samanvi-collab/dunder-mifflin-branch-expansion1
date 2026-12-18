import type { IncomingMessage, ServerResponse } from 'node:http';
import process from 'node:process';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error: 'Method not allowed. Use GET for health probe.' }));
    return;
  }

  const region = process.env.VERCEL_REGION?.trim() || 'local-node';
  const commitSha = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || null;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(
    JSON.stringify({
      ok: true,
      service: 'branchconnect-cloud-api',
      checkpoint: 4,
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-http',
      region,
      commitSha,
      serverTimestampMs: Date.now(),
      capabilities: {
        networkHealthProbe: true,
        paperSupplyIngest: true,
        prometheusMetrics: true,
      },
    })
  );
}
