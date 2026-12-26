/** What another application shares is caught by the service worker. If it is not there yet, only the console opens. */
export const POST = () => new Response(null, { status: 303, headers: { Location: "/" } });
export const GET = POST;
