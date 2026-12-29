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
    _request: Request,
    _response: Response,
    data: ArrayBuffer,
  ): Promise<ArrayBuffer> {
    return data;
  }
}

export const requestInterceptor = new BatcaveInterceptor("main");

// The site's own JS guard returns a 404 page with this script, unlike a real
// Cloudflare challenge which sets the cf-mitigated header.
function isBotCheckPage(html: string): boolean {
  return (
    /\.open\(\s*["']POST["']\s*,\s*["']\/_v["']/.test(html) ||
    (html.includes("pow_nonce") && html.includes("pow_hash"))
  );
}

async function cloudflareChallenge(): Promise<CloudflareError> {
  return new CloudflareError({
    url: DOMAIN,
    method: "GET",
    headers: {
      "user-agent": await Application.getDefaultUserAgent(),
      referer: DOMAIN,
      origin: DOMAIN,
    },
  });
}

function copyRequest(request: Request): Request {
  return {
    url: request.url,
    method: request.method,
    headers: request.headers ? { ...request.headers } : undefined,
    body: request.body,
    cookies: request.cookies ? { ...request.cookies } : undefined,
  };
}

export async function makeRequest(request: Request): Promise<string> {
  const originalRequest = copyRequest(request);

  for (let attempt = 0; attempt < 2; attempt++) {
    // Interceptors mutate the request object; retrying with a fresh copy lets
    // the cookie interceptor inject the guard cookies obtained from /_v.
    const [response, buffer] = await Application.scheduleRequest(copyRequest(originalRequest));
    const body = Application.arrayBufferToUTF8String(buffer);

    if (
      response.headers["cf-mitigated"] === "challenge" ||
      response.status === 403 ||
      response.status === 503
    ) {
      throw await cloudflareChallenge();
    }

    if (isBotCheckPage(body)) {
      if (attempt > 0) throw await cloudflareChallenge();

      // Solve the site guard inline and retry; this avoids prompting the user
      // for a challenge the website would have resolved by itself.
      const guardBody = solveGuardChallenge(body);
      const [guardResponse] = await Application.scheduleRequest({
        url: `${DOMAIN}/_v`,
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: guardBody,
      });
      if (guardResponse.status < 200 || guardResponse.status >= 300) {
        throw new Error(`Bot-check request failed with status ${guardResponse.status}`);
      }
      continue;
    }

    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Request to ${request.url} failed with status ${response.status}`);
    }

    return body;
  }

  throw new Error(`Request to ${request.url} was still blocked by the bot check`);
}
