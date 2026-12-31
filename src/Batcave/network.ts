// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  BasicRateLimiter,
  CloudflareError,
  CookieStorageInterceptor,
  PaperbackInterceptor,
  type Request,
  type Response,
} from "@paperback/types";

import { DOMAIN } from "./models";
import { solveGuardChallenge } from "./utils";

export const rateLimiter = new BasicRateLimiter("rateLimiter", {
  numberOfRequests: 3,
  bufferInterval: 1,
  ignoreImages: true,
});

export const cookieStorageInterceptor = new CookieStorageInterceptor({
  storage: "stateManager",
});

export class BatcaveInterceptor extends PaperbackInterceptor {
  override async interceptRequest(request: Request): Promise<Request> {
    request.headers = {
      ...request.headers,
      origin: DOMAIN,
      referer: DOMAIN,
      "user-agent": await Application.getDefaultUserAgent(),
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
      "accept-language": "en-US,en;q=0.5",
      "accept-encoding": "gzip, deflate, br",
      "x-requested-with": "com.batcave.android",
      // The hydrated chapter data only returns real image URLs when the
      // request looks same-origin and includes a Referer; otherwise it falls
      // back to grey placeholder images.
      "sec-fetch-site": "same-origin",
      "sec-fetch-mode": "cors",
      "sec-fetch-dest": "empty",
    };
    return request;
  }

  override async interceptResponse(
    request: Request,
    response: Response,
    data: ArrayBuffer,
  ): Promise<ArrayBuffer> {
    if (response.headers["cf-mitigated"] === "challenge") {
      throw await cloudflareError();
    }

    if (response.status < 200 || response.status >= 300) {
      // The site's own JS guard answers with a non-2xx challenge page instead
      // of the requested content. makeRequest solves it inline and retries, so
      // it is not an error. Reading the body here is a deliberate exception.
      if (isBotCheckPage(Application.arrayBufferToUTF8String(data))) return data;

      throw new Error(`Request to ${request.url} failed with status ${response.status}`);
    }

    return data;
  }
}

export const requestInterceptor = new BatcaveInterceptor("main");

// The site's own JS guard serves this page instead of the content, unlike a
// real Cloudflare challenge which sets the cf-mitigated header.
function isBotCheckPage(html: string): boolean {
  return (
    /\.open\(\s*["']POST["']\s*,\s*["']\/_v["']/.test(html) ||
    (html.includes("pow_nonce") && html.includes("pow_hash"))
  );
}

async function cloudflareError(): Promise<CloudflareError> {
  return new CloudflareError({
    // Always use the site root. It shows the challenge, and the app keys
    // pending bypasses by URL: discovery loads several pages at once, so
    // per-request URLs would prompt for a bypass once per page.
    url: DOMAIN,
    method: "GET",
    headers: {
      "user-agent": await Application.getDefaultUserAgent(),
      referer: DOMAIN,
      origin: DOMAIN,
    },
  });
}

export async function makeRequest(request: Request): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt++) {
    // Interceptors mutate the request object; retrying with a fresh copy lets
    // the cookie interceptor inject the guard cookies obtained from /_v.
    const [, buffer] = await Application.scheduleRequest({
      url: request.url,
      method: request.method,
      headers: request.headers ? { ...request.headers } : undefined,
      body: request.body,
      cookies: request.cookies ? { ...request.cookies } : undefined,
    });
    const body = Application.arrayBufferToUTF8String(buffer);

    if (isBotCheckPage(body)) {
      if (attempt > 0) throw await cloudflareError();

      // Solve the site guard inline and retry; this avoids prompting the user
      // for a challenge the website would have resolved by itself.
      await Application.scheduleRequest({
        url: `${DOMAIN}/_v`,
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: solveGuardChallenge(body),
      });
      continue;
    }

    return body;
  }

  throw new Error(`Request to ${request.url} was still blocked by the bot check`);
}
