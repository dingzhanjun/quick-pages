// Liveness check for the Docker health check and the deploy.
export function GET() {
  return Response.json({ ok: true });
}
