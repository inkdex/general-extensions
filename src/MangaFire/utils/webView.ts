// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { type BasicRateLimiter, type CookieStorageInterceptor } from "@paperback/types";

import { DOMAIN } from "../models";

const REQUEST_TIMEOUT_MS = 30000;
const MAX_CONCURRENT_REQUESTS = 4;

export interface ApiRequest {
  // Relative to the site's axios baseURL (`/api/v2`), e.g. `/titles/dkw`.
  path: string;
  params?: Record<string, unknown>;
}

type ApiResult = { data: unknown } | { status?: number; message: string };

let cachedHomeHtml: string | null = null;

/**
 * Runs the requests through the site's own axios, one WebView load per rate-limiter budget, and
 * returns the response bodies in request order.
 *
 * API responses are encrypted with keys that only the page holds, so the requests must be sent
 * and decoded in the page rather than replayed from the extension with a signed URL.
 *
 * The page's own startup requests hit the same endpoints, so outgoing XHRs are matched against
 * `axios.getUri(config)` (minus `vrf`) and everything that isn't ours is blocked.
 */
export async function fetchApi<T>(
  cookieInterceptor: CookieStorageInterceptor,
  rateLimiter: BasicRateLimiter,
  ...requests: ApiRequest[]
): Promise<T[]> {
  const pageUrl = `${DOMAIN}/home`;
  if (!cachedHomeHtml) {
    const [response, buffer] = await Application.scheduleRequest({ url: pageUrl, method: "GET" });
    if (response.status >= 400) {
      throw new Error(`Failed to fetch ${pageUrl}: HTTP ${response.status}`);
    }
    cachedHomeHtml = Application.arrayBufferToUTF8String(buffer).replace(
      /(["'])\/\/([a-zA-Z0-9.-]+)/g,
      "$1https://$2",
    );
  }
  const html = cachedHomeHtml;

  const responses: T[] = [];
  const chunkSize = rateLimiter.options.numberOfRequests;
  for (let offset = 0; offset < requests.length; offset += chunkSize) {
    const chunk = requests.slice(offset, offset + chunkSize);

    const hookSource = `
      (function () {
        const requests = ${JSON.stringify(chunk.map(({ path, params }) => ({ path, params: params ?? {} })))};
        const ours = new Set();
        const results = [];
        let resolveFn;
        window.__apiResults = new Promise((resolve) => {
          resolveFn = resolve;
        });

        const timer = setTimeout(() => resolveFn(results), ${REQUEST_TIMEOUT_MS});

        // axios.getUri leaves "'" literal while the page's real request sends "%27", so an
        // apostrophe in the keyword would never match.
        const canon = (s) =>
          s.replace(/%(21|27|28|29|2a)/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));

        Object.defineProperty(Object.prototype, "interceptors", {
          configurable: true,
          get() {
            return this._interceptors;
          },
          set(val) {
            this._interceptors = val;
            if (this?.get && this?.post) {
              window.__siteAxios = this;
            }
          },
        });

        let attempts = 0;
        const interval = setInterval(() => {
          attempts++;
          const axios = window.__siteAxios;
          if (axios) {
            clearInterval(interval);
            requests.forEach((req) => ours.add(canon(axios.getUri({ url: req.path, params: req.params }))));

            let next = 0;
            let done = 0;
            for (let w = 0; w < ${MAX_CONCURRENT_REQUESTS}; w++) {
              (async () => {
                while (next < requests.length) {
                  const i = next++;
                  const { path, params } = requests[i];
                  try {
                    const response = await axios.get(path, { params });
                    results[i] = { data: response.data };
                  } catch (error) {
                    results[i] = {
                      status: error?.response?.status,
                      message: error?.response?.data?.message ?? String(error),
                    };
                  }
                  if (++done === requests.length) {
                    clearTimeout(timer);
                    resolveFn(results);
                  }
                }
              })();
            }
          } else if (attempts > 100) {
            clearInterval(interval);
          }
        }, 50);

        const originalOpen = XMLHttpRequest.prototype.open;
        const originalSend = XMLHttpRequest.prototype.send;

        XMLHttpRequest.prototype.open = function (method, url) {
          if (typeof url === "string" && url.includes("/api/")) {
            const unsigned = url
              .replace(/^https?:\\/\\/[^/]+/, "")
              .replace(/([?&])vrf=[^&]*$/, "")
              .replace(/[?&]$/, "");
            this._blocked = !ours.has(canon(unsigned));
          }
          return originalOpen.apply(this, arguments);
        };

        XMLHttpRequest.prototype.send = function () {
          if (this._blocked) return;
          return originalSend.apply(this, arguments);
        };

        if (window.fetch) {
          const originalFetch = window.fetch;
          window.fetch = function (input) {
            const urlStr = typeof input === "string" ? input : input?.url;
            if (typeof urlStr === "string" && urlStr.includes("/api/")) {
              return Promise.resolve(new Response(JSON.stringify({})));
            }
            return originalFetch.apply(this, arguments);
          };
        }
      })();
    `;

    const scriptTag = `<script>${hookSource}</script>`;
    const fullHtml = html.includes("<head>")
      ? html.replace("<head>", `<head>${scriptTag}`)
      : `${scriptTag}${html}`;

    // One slot for the page load plus one per API request; a full chunk overshoots the budget by one.
    for (let i = 0; i <= chunk.length; i++) {
      await rateLimiter.interceptRequest({ url: pageUrl, method: "GET" });
    }

    const result = await Application.executeInWebView({
      source: {
        html: fullHtml,
        baseUrl: pageUrl,
        loadCSS: false,
        loadImages: false,
        userAgent: await Application.getDefaultUserAgent(),
      },
      inject: "return window.__apiResults;",
      storage: { cookies: cookieInterceptor.cookiesForUrl(pageUrl) },
    });

    const results = (result.result ?? []) as (ApiResult | null | undefined)[];
    for (const [index, request] of chunk.entries()) {
      const entry = results[index];
      if (!entry) throw new Error(`MangaFire API request timed out for ${request.path}`);
      if (!("data" in entry)) {
        throw new Error(
          `MangaFire API error: ${entry.message}${entry.status ? ` (HTTP ${entry.status})` : ""}`,
        );
      }
      responses.push(entry.data as T);
    }
  }

  return responses;
}
