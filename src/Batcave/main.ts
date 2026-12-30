// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  DiscoverSectionType,
  type AdvancedSearchForm,
  type Chapter,
  type ChapterDetails,
  type Cookie,
  type DiscoverSection,
  type DiscoverSectionItem,
  type ExtensionImpl,
  type PagedResults,
  type Request,
  type SearchQuery,
  type SearchResultItem,
  type SortingOption,
  type SourceManga,
} from "@paperback/types";

import { BatcaveAdvancedSearchForm } from "./forms";
import {
  DISCOVERY_CACHE_MS,
  DOMAIN,
  GENRES,
  GENRE_FILTERS,
  type DiscoverItem,
  type Metadata,
} from "./models";
import { cookieStorageInterceptor, makeRequest, rateLimiter, requestInterceptor } from "./network";
import {
  mangaUrl,
  parseNewsId,
  parseCatalogueSection,
  parseChapterDetails,
  parseChapters,
  parseGenres,
  parseMangaDetails,
  parseNewComicsSection,
  parsePopularSection,
  parseReaderPage,
  parseSearchResults,
} from "./parsers";
import pbConfig from "./pbconfig";
import { solveProofOfWork } from "./utils";
class BatcaveExtension implements ExtensionImpl<typeof pbConfig> {
  // Shares the homepage request between the discovery sections that need it.
  private discoveryPages = new Map<string, { promise: Promise<string>; expiresAt: number }>();

  async initialise(): Promise<void> {
    rateLimiter.registerInterceptor();
    cookieStorageInterceptor.registerInterceptor();
    requestInterceptor.registerInterceptor();
  }

  async cloudflareBypassCompleted(
    _request: Request,
    cookies: Cookie[],
    _localStorage: Record<string, string>,
  ): Promise<void> {
    for (const cookie of cookieStorageInterceptor.cookies) {
      cookieStorageInterceptor.deleteCookie(cookie);
    }

    for (const cookie of cookies) {
      if (cookie.expires && cookie.expires.getTime() <= Date.now()) {
        continue;
      }
      cookieStorageInterceptor.setCookie(cookie);
    }
  }

  async getDiscoverSections(): Promise<DiscoverSection[]> {
    return [
      {
        id: "popular_section",
        title: "Popular",
        type: DiscoverSectionType.featured,
      },
      {
        id: "catalogue_section",
        title: "Catalogue",
        type: DiscoverSectionType.simpleCarousel,
      },
      {
        id: "new_comic_section",
        title: "New Comics",
        type: DiscoverSectionType.simpleCarousel,
      },
      { id: "genres", title: "Genres", type: DiscoverSectionType.genres },
    ];
  }

  async getDiscoverSectionItems(
    section: DiscoverSection,
    metadata: Metadata | undefined,
  ): Promise<PagedResults<DiscoverSectionItem>> {
    const sections: Record<
      string,
      (body: string) => { items: DiscoverItem[]; nextPageUrl: string | undefined }
    > = {
      popular_section: parsePopularSection,
      catalogue_section: parseCatalogueSection,
      new_comic_section: parseNewComicsSection,
    };
    const parseSection = sections[section.id];
    if (section.id !== "genres" && !parseSection) {
      throw new Error(`Unknown discover section "${section.id}"`);
    }

    const url =
      metadata?.nextPageUrl ??
      (section.id === "catalogue_section" ? `${DOMAIN}/comix` : `${DOMAIN}/`);
    let body: string;
    if (metadata?.nextPageUrl) {
      body = await makeRequest({ url: url, method: "GET" });
    } else {
      const cached = this.discoveryPages.get(url);
      if (cached && cached.expiresAt > Date.now()) {
        body = await cached.promise;
      } else {
        const promise = makeRequest({ url: url, method: "GET" });
        const entry = { promise: promise, expiresAt: Date.now() + DISCOVERY_CACHE_MS };
        this.discoveryPages.set(url, entry);
        promise.catch(() => {
          if (this.discoveryPages.get(url) === entry) {
            this.discoveryPages.delete(url);
          }
        });
        body = await promise;
      }
    }

    if (section.id === "genres") {
      const liveGenres = parseGenres(body);
      const genres = liveGenres.length > 0 ? liveGenres : GENRES;
      const items = genres.map((item) => ({
        type: "genresCarouselItem" as const,
        searchQuery: { title: "", metadata: { genreUrl: item.id } },
        name: item.value,
      }));
      return { items };
    }

    const { items, nextPageUrl } = parseSection!(body);
    const collectedIds = [...(metadata?.collectedIds ?? [])];
    const uniqueItems = items.filter((item) => {
      if (collectedIds.includes(item.mangaId)) return false;
      collectedIds.push(item.mangaId);
      return true;
    });

    return {
      items: uniqueItems,
      metadata: nextPageUrl ? { nextPageUrl, collectedIds } : undefined,
    };
  }

  // Mirrors the website's search sort links: Relevance (default), Popular, Newest.
  async getSortingOptions(_query: SearchQuery<Metadata>): Promise<SortingOption[]> {
    return [
      { id: "relevance", label: "Relevance" },
      { id: "popular", label: "Popular" },
      { id: "new", label: "Newest" },
    ];
  }

  async getAdvancedSearchForm(query: SearchQuery<Metadata>): Promise<AdvancedSearchForm> {
    return new BatcaveAdvancedSearchForm(query, GENRE_FILTERS);
  }

  async getSearchResults(
    query: SearchQuery<Metadata>,
    metadata: Metadata | undefined,
    sortingOption: SortingOption | undefined,
  ): Promise<PagedResults<SearchResultItem>> {
    const title = query.title.trim();
    if (!title) {
      // The website's genre filter is tri-state and uses the route
      // /ComicList/g=1,2/exc_g=3/ for included and excluded genres.
      const included: string[] = [];
      const excluded: string[] = [];
      for (const [id, state] of Object.entries(query.metadata?.genres ?? {})) {
        if (state === "included") included.push(id);
        if (state === "excluded") excluded.push(id);
      }

      const filterSegments: string[] = [];
      if (included.length > 0) filterSegments.push(`g=${included.join(",")}`);
      if (excluded.length > 0) filterSegments.push(`exc_g=${excluded.join(",")}`);
      const filterUrl =
        filterSegments.length > 0 ? `${DOMAIN}/ComicList/${filterSegments.join("/")}/` : undefined;

      const body = await makeRequest({
        url: metadata?.nextPageUrl ?? filterUrl ?? query.metadata?.genreUrl ?? `${DOMAIN}/comix`,
        method: "GET",
      });
      const { items, nextPageUrl } = parseCatalogueSection(body);
      const collectedIds = [...(metadata?.collectedIds ?? [])];
      const results: SearchResultItem[] = [];

      for (const item of items) {
        if (collectedIds.includes(item.mangaId)) continue;
        collectedIds.push(item.mangaId);
        results.push({
          mangaId: item.mangaId,
          title: item.title,
          imageUrl: item.imageUrl,
          subtitle: item.subtitle,
          metadata: item.metadata,
        });
      }

      return {
        items: results,
        metadata: nextPageUrl ? { nextPageUrl, collectedIds } : undefined,
      };
    }

    // The website uses ?sort=popular/new; relevance is the default without a parameter.
    const sortParam =
      sortingOption?.id === "popular" ? "popular" : sortingOption?.id === "new" ? "new" : undefined;
    const searchUrl = (term: string) => {
      const encoded = encodeURIComponent(term.replace(/^\/+|\/+$/g, ""));
      return `${DOMAIN}/search/${encoded}${sortParam ? `?sort=${sortParam}` : ""}`;
    };

    let result = parseSearchResults(
      await makeRequest({ url: metadata?.nextPageUrl ?? searchUrl(title), method: "GET" }),
    );

    if (result.items.length === 0 && !metadata) {
      const relaxed = title
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (relaxed && relaxed !== title) {
        result = parseSearchResults(await makeRequest({ url: searchUrl(relaxed), method: "GET" }));
      }
    }

    return {
      items: result.items,
      metadata: result.nextPageUrl ? { nextPageUrl: result.nextPageUrl } : undefined,
    };
  }

  async getMangaDetails(mangaId: string): Promise<SourceManga> {
    const body = await makeRequest({ url: mangaUrl(mangaId), method: "GET" });
    return { mangaId: mangaId, mangaInfo: parseMangaDetails(body) };
  }

  async getChapters(sourceManga: SourceManga): Promise<Chapter[]> {
    const body = await makeRequest({ url: mangaUrl(sourceManga.mangaId), method: "GET" });
    return parseChapters(body).map((chapter) => ({
      ...chapter,
      sourceManga: sourceManga,
      langCode: pbConfig.language,
    }));
  }

  async getChapterDetails(chapter: Chapter): Promise<ChapterDetails> {
    const newsId = parseNewsId(chapter.sourceManga.mangaId);
    if (!newsId) {
      throw new Error(`Could not read a news id from mangaId "${chapter.sourceManga.mangaId}"`);
    }

    const readerBody = await makeRequest({
      url: `${DOMAIN}/reader/${newsId}/${chapter.chapterId}`,
      method: "GET",
    });
    const reader = parseReaderPage(readerBody);

    if (!reader.rk || (reader.pages ?? 0) <= 1) {
      return {
        id: chapter.chapterId,
        mangaId: chapter.sourceManga.mangaId,
        pages: reader.images ?? [],
      };
    }

    const proof = solveProofOfWork(reader.rk, reader.rp ?? "r", reader.rv ?? 11);
    const body = await makeRequest({
      url: `${DOMAIN}/engine/ajax/controller.php?mod=api&action=reader/getChapterData`,
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: `news_id=${newsId}&chapter_id=${chapter.chapterId}&rk=${encodeURIComponent(reader.rk)}&rn=${proof.rn}&rs=${proof.rs}&rp=${encodeURIComponent(reader.rp ?? "r")}&hydrate=1`,
    });

    return {
      id: chapter.chapterId,
      mangaId: chapter.sourceManga.mangaId,
      pages: parseChapterDetails(body),
    };
  }
}

export const Batcave = new BatcaveExtension();
