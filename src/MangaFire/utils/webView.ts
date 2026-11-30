/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Inkdex */

import { type BasicRateLimiter, type CookieStorageInterceptor } from "@paperback/types";

import { DOMAIN } from "../models";
import { cacheGet, cacheSet } from "./cache";

const VRF_CACHE_KEY = "mangafire_vrf_cache";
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
 * Has the site's own axios sign a request and returns the signed URL.
 *
 * The outgoing XHR is matched against `axios.getUri(config)` (minus `vrf`) rather than a regex,
 * because the page's own startup requests hit the same endpoints and would otherwise be mistaken
 * for ours.
 */
export async function getVrfUrl(
  { path, params }: ApiRequest,
  cookieInterceptor: CookieStorageInterceptor,
  rateLimiter: BasicRateLimiter,
): Promise<string> {
  const cacheKey = `${path}?${JSON.stringify(params ?? {})}`;
  const cached = cacheGet(VRF_CACHE_KEY, cacheKey);
  if (cached) return cached;

  const pageUrl = `${DOMAIN}/home`;
  const html = await getHomeHtml();

  const hookSource = `
    (function () {
      let resolveFn;
      window.__vrfCapture = new Promise((resolve) => {
        resolveFn = resolve;
      });

      const path = ${JSON.stringify(path)};
      const params = ${JSON.stringify(params ?? {})};
      let expected = null;

      // axios.getUri leaves "'" literal while the page's real request sends "%27", so an
      // apostrophe in the keyword would never match and the capture would time out.
      const canon = (s) =>
        s.replace(/%(21|27|28|29|2a)/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));

      const timer = setTimeout(() => resolveFn(""), ${CAPTURE_TIMEOUT_MS});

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
        if (window.__siteAxios) {
          clearInterval(interval);
          try {
            expected = canon(window.__siteAxios.getUri({ url: path, params }));
            window.__siteAxios.get(path, { params }).catch(() => {});
          } catch (e) {
          }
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
          if (expected && canon(unsigned) === expected && url.includes("vrf=")) {
            clearTimeout(timer);
            resolveFn(url);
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

  const signedUrl = result.result;
  if (typeof signedUrl !== "string" || !signedUrl) {
    throw new Error(`VRF capture timed out for ${path}`);
  }

  cacheSet(VRF_CACHE_KEY, cacheKey, signedUrl);
  return signedUrl;
}
