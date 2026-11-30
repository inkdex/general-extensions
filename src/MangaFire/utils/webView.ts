/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Inkdex */

import { type BasicRateLimiter, type CookieStorageInterceptor } from "@paperback/types";

import { DOMAIN } from "../models";
import { cacheGet, cacheSet } from "./cache";

const VRF_CACHE_KEY = "mangafire_vrf_cache";
const VRF_CACHE_TTL_MS = 5 * 60 * 1000;
const CAPTURE_TIMEOUT_MS = 10000;

export interface ApiRequest {
  // Relative to the site's axios baseURL (`/api/v2`), e.g. `/titles/dkw`.
  path: string;
  params?: Record<string, unknown>;
}

let cachedHomeHtml: string | null = null;

async function getHomeHtml(): Promise<string> {
  if (cachedHomeHtml) return cachedHomeHtml;

  const pageUrl = `${DOMAIN}/home`;
  const [response, buffer] = await Application.scheduleRequest({ url: pageUrl, method: "GET" });
  if (response.status >= 400) {
    throw new Error(`Failed to fetch ${pageUrl}: HTTP ${response.status}`);
  }

  cachedHomeHtml = Application.arrayBufferToUTF8String(buffer).replace(
    /(["'])\/\/([a-zA-Z0-9.-]+)/g,
    "$1https://$2",
  );
  return cachedHomeHtml;
}

/**
 * Has the site's own axios sign every request in a single WebView load, so paging through a long
 * chapter list costs one page load instead of one per page.
 *
 * Each outgoing XHR is matched against `axios.getUri(config)` (minus `vrf`) rather than a regex,
 * because the page's own startup requests hit the same endpoints and would otherwise be mistaken
 * for ours. Results are returned in request order.
 */
export async function getVrfUrls(
  requests: ApiRequest[],
  cookieInterceptor: CookieStorageInterceptor,
  rateLimiter: BasicRateLimiter,
): Promise<string[]> {
  const cacheKeys = requests.map((r) => `${r.path}?${JSON.stringify(r.params ?? {})}`);
  const urls = cacheKeys.map((key) => cacheGet(VRF_CACHE_KEY, key));
  const missing = requests.flatMap((request, index) => (urls[index] ? [] : [{ request, index }]));
  if (missing.length === 0) return urls as string[];

  const pageUrl = `${DOMAIN}/home`;
  const html = await getHomeHtml();

  const hookSource = `
    (function () {
      const requests = ${JSON.stringify(missing.map(({ request }) => ({ path: request.path, params: request.params ?? {} })))};
      const indexByUri = {};
      const signed = {};
      let signedCount = 0;
      let resolveFn;
      window.__vrfCapture = new Promise((resolve) => {
        resolveFn = resolve;
      });

      const timer = setTimeout(() => resolveFn(signed), ${CAPTURE_TIMEOUT_MS});

      // axios.getUri leaves "'" literal while the page's real request sends "%27", so an
      // apostrophe in the keyword would never match and the capture would time out.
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
          requests.forEach((req, i) => {
            indexByUri[canon(axios.getUri({ url: req.path, params: req.params }))] = i;
          });
          requests.forEach((req) => axios.get(req.path, { params: req.params }).catch(() => {}));
        } else if (attempts > 100) {
          clearInterval(interval);
        }
      }, 50);

      const originalOpen = XMLHttpRequest.prototype.open;
      const originalSend = XMLHttpRequest.prototype.send;

      XMLHttpRequest.prototype.open = function (method, url) {
        if (typeof url === "string" && url.includes("/api/")) {
          this._blocked = true;
          const unsigned = url
            .replace(/^https?:\\/\\/[^/]+/, "")
            .replace(/([?&])vrf=[^&]*$/, "")
            .replace(/[?&]$/, "");
          const index = indexByUri[canon(unsigned)];
          if (index !== undefined && url.includes("vrf=") && !(index in signed)) {
            signed[index] = url;
            if (++signedCount === requests.length) {
              clearTimeout(timer);
              resolveFn(signed);
            }
          }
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

  await rateLimiter.interceptRequest({ url: pageUrl, method: "GET" });

  const result = await Application.executeInWebView({
    source: {
      html: fullHtml,
      baseUrl: pageUrl,
      loadCSS: false,
      loadImages: false,
      userAgent: await Application.getDefaultUserAgent(),
    },
    inject: "return window.__vrfCapture;",
    storage: { cookies: cookieInterceptor.cookiesForUrl(pageUrl) },
  });

  const signed = (result.result ?? {}) as Record<number, string>;
  for (const [position, { index, request }] of missing.entries()) {
    const url = signed[position];
    if (!url) throw new Error(`VRF capture timed out for ${request.path}`);
    urls[index] = url;
    cacheSet(VRF_CACHE_KEY, cacheKeys[index], url, VRF_CACHE_TTL_MS);
  }

  return urls as string[];
}
