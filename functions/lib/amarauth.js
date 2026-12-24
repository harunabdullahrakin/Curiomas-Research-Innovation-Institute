import * as oidc from 'openid-client';

const issuer = new URL('https://amarauth.vercel.app');
const flowCookie = '__Host-amarauth-flow';
const flowSeconds = 600;
let cached;

export function readCookie(request, name) {
  const pair = (request.headers.get('Cookie') || '').split(';').map(value => value.trim())
    .find(value => value.startsWith(name + '='));
  try { return pair ? decodeURIComponent(pair.slice(name.length + 1)) : ''; }
  catch { return ''; }
}

export function secureCookie(name, value, ttl) {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${ttl}; HttpOnly; Secure; SameSite=Lax`;
}

export function redirectTo(location, cookies = []) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
}

export function amarAuthEnabled(env) {
  return Boolean(env.AMARAUTH_CLIENT_ID && env.AMARAUTH_CLIENT_SECRET);
}

function configuration(env) {
  const { AMARAUTH_CLIENT_ID: id, AMARAUTH_CLIENT_SECRET: secret } = env;
  if (!id || !secret) throw new Error('AmarAuth is not configured.');
  if (cached?.id === id && cached.secret === secret) return cached.promise;
  const entry = { id, secret };
  entry.promise = oidc.discovery(issuer, id, {
    client_secret: secret, id_token_signed_response_alg: 'RS256',
  }, oidc.ClientSecretBasic(), {
    timeout: 10, execute: [oidc.enableNonRepudiationChecks],
  }).catch(error => {
    if (cached === entry) cached = undefined;
    throw error;
  });
  cached = entry;
  return entry.promise;
}

export async function startLogin(request, env, callback) {
  const current = new URL(request.url);
  if (current.origin !== callback.origin) return redirectTo(new URL(current.pathname, callback).href);
  const config = await configuration(env);
  const flow = {
    state: oidc.randomState(), nonce: oidc.randomNonce(), verifier: oidc.randomPKCECodeVerifier(),
    expires: Date.now() + flowSeconds * 1000,
  };
  const url = oidc.buildAuthorizationUrl(config, {
    redirect_uri: callback.href, scope: 'openid email profile', state: flow.state, nonce: flow.nonce,
    code_challenge: await oidc.calculatePKCECodeChallenge(flow.verifier), code_challenge_method: 'S256',
  });
  return redirectTo(url.href, [secureCookie(flowCookie, JSON.stringify(flow), flowSeconds)]);
}

export function clearFlow() { return secureCookie(flowCookie, '', 0); }

export async function finishLogin(request, env, callback) {
  const current = new URL(request.url);
  if (current.origin !== callback.origin || current.pathname !== callback.pathname) throw new Error('Invalid callback.');
  const flow = JSON.parse(readCookie(request, flowCookie) || 'null');
  if (!flow || typeof flow.state !== 'string' || typeof flow.nonce !== 'string'
    || typeof flow.verifier !== 'string' || !(flow.expires > Date.now())) throw new Error('Sign-in expired.');
  const config = await configuration(env);
  const tokens = await oidc.authorizationCodeGrant(config, current, {
    expectedState: flow.state, expectedNonce: flow.nonce, pkceCodeVerifier: flow.verifier,
  });
  const claims = tokens.claims();
  if (!claims?.sub) throw new Error('Missing AmarAuth identity.');
  const user = await oidc.fetchUserInfo(config, tokens.access_token, claims.sub);
  if (user.email_verified !== true || typeof user.email !== 'string' || !user.email.trim()) {
    throw new Error('A verified email is required.');
  }
  return { sub: claims.sub, email: user.email.trim().toLowerCase(),
    name: typeof user.name === 'string' ? user.name : '' };
}
