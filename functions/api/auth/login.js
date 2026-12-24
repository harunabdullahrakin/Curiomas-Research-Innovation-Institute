export function onRequest() {
  return Response.json({ error: 'This sign-in method has been retired. Use AmarAuth.' }, {
    status: 410,
    headers: { 'Cache-Control': 'no-store' },
  });
}
