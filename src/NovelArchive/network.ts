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

// Covers are images without a file extension, which the rate limiter would count as other requests
function isCover(url: string): boolean {
  return /\/cover(\?|$)/.test(url);
}

class MainRateLimiter extends BasicRateLimiter {
  override async interceptRequest(request: Request): Promise<Request> {
    return isCover(request.url) ? request : super.interceptRequest(request);
  }
}

export const mainRateLimiter = new MainRateLimiter("rateLimiter", {
  numberOfRequests: 20,
  bufferInterval: 8,
  ignoreImages: true,
});

export const cookieStorageInterceptor = new CookieStorageInterceptor({ storage: "stateManager" });

class MainInterceptor extends PaperbackInterceptor {
  override async interceptRequest(request: Request): Promise<Request> {
    return {
      ...request,
      headers: {
        ...request.headers,
        referer: `${DOMAIN}/`,
        "user-agent": await Application.getDefaultUserAgent(),
        // Covers only redirect to the image when the request accepts images
        accept: isCover(request.url)
          ? "image/avif,image/webp,image/*,*/*;q=0.8"
          : "application/json, */*;q=0.8",
      },
    };
  }

  override async interceptResponse(
    request: Request,
    response: Response,
    data: ArrayBuffer,
  ): Promise<ArrayBuffer> {
    if (response.headers["cf-mitigated"] === "challenge") {
      throw new CloudflareError({
        url: request.url,
        method: "GET",
        headers: { "user-agent": await Application.getDefaultUserAgent() },
      });
    }

    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Request to ${request.url} failed with status ${response.status}`);
    }

    return data;
  }
}

export const mainInterceptor = new MainInterceptor("interceptor");

export async function makeRequest(request: Request): Promise<string> {
  const [, buffer] = await Application.scheduleRequest(request);
  return Application.arrayBufferToUTF8String(buffer);
}
