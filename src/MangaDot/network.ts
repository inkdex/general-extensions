// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  BasicRateLimiter,
  CloudflareError,
  CookieStorageInterceptor,
  PaperbackInterceptor,
  URL,
  type Cookie,
  type Request,
  type Response,
} from "@paperback/types";

import { DOMAIN } from "./models";
import { parseProfile } from "./parsers";

export const rateLimiter = new BasicRateLimiter("rateLimiter", {
  numberOfRequests: 5,
  bufferInterval: 1,
  ignoreImages: true,
});

export class MangaDotInterceptor extends PaperbackInterceptor {
  override async interceptRequest(request: Request): Promise<Request> {
    request.headers = {
      "user-agent": await Application.getDefaultUserAgent(),
      ...request.headers,
    };
    return request;
  }

  override async interceptResponse(
    _request: Request,
    _response: Response,
    data: ArrayBuffer,
  ): Promise<ArrayBuffer> {
    return data;
  }
}

/** Cookies of the Cloudflare challenge, saved by `cloudflareBypassCompleted`. */
export const cloudflareCookies = new CookieStorageInterceptor({
  storage: "stateManager",
});

/** The session cookie of the account. */
export const loginCookies = new CookieStorageInterceptor({
  storage: "stateManager",
});

export async function makeRequest(request: Request): Promise<string> {
  const [response, buffer] = await Application.scheduleRequest(request);

  if (response.headers?.["cf-mitigated"] === "challenge") {
    throw new CloudflareError({
      url: `${DOMAIN}/`,
      method: "GET",
      headers: {
        "user-agent": await Application.getDefaultUserAgent(),
      },
    });
  }

  if (response.status < 200 || response.status >= 300) {
    throw new Error(`Request to ${request.url} failed with status ${response.status}`);
  }

  return Application.arrayBufferToUTF8String(buffer);
}

/** `apiUrl(["api", "manga", "1"], { page: "2" })` -> `https://mangadot.net/api/manga/1?page=2` */
export function apiUrl(path: string[], query: Record<string, string | string[]> = {}): string {
  const url = new URL(DOMAIN);
  path.forEach((component) => url.addPathComponent(component));
  for (const [key, value] of Object.entries(query)) {
    url.setQueryItem(key, value);
  }
  return url.toString();
}

const AUTH_COOKIE_NAME = "__Secure-mangadot_session";
const USERNAME_KEY = "MangaDot_Username";

export function getUsername(): string | undefined {
  return Application.getSecureState(USERNAME_KEY) as string | undefined;
}

export function isLoggedIn(): boolean {
  return (getUsername() ?? "").length > 0;
}

/** Saves the session cookie, then asks the website who the account is. */
export async function logIn(cookies: Cookie[]): Promise<void> {
  const authCookies = cookies.filter((cookie) => cookie.name === AUTH_COOKIE_NAME);
  if (authCookies.length === 0) return;
  authCookies.forEach((cookie) => loginCookies.setCookie(cookie));
  await refreshLogin();
  Application.invalidateDiscoverSections();
}

export function logOut(): void {
  loginCookies.cookies.forEach((cookie) => loginCookies.deleteCookie(cookie));
  Application.setSecureState(undefined, USERNAME_KEY);
  Application.invalidateDiscoverSections();
}

/** Asks the website who is logged in and logs out when the session is not valid anymore. */
export async function refreshLogin(): Promise<void> {
  const hasSession = loginCookies.cookies.some((cookie) => cookie.name === AUTH_COOKIE_NAME);
  if (!hasSession && !isLoggedIn()) return;

  let body: string;
  try {
    body = await makeRequest({ url: apiUrl(["api", "profile"]), method: "GET" });
  } catch (error) {
    // An expired session is answered with 401 or 403 (the status is in the message of
    // makeRequest). Every other failure, such as being offline, must not log the user out.
    if (error instanceof Error && /status (401|403)\b/.test(error.message)) {
      logOut();
      return;
    }
    throw error;
  }

  const username = parseProfile(body);
  if (!username) {
    logOut();
    return;
  }
  Application.setSecureState(username, USERNAME_KEY);
}
