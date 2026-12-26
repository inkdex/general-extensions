// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  BasicRateLimiter,
  CookieStorageInterceptor,
  DiscoverSectionType,
  type AdvancedSearchForm,
  type Chapter,
  type ChapterDetails,
  type Cookie,
  type DiscoverSection,
  type DiscoverSectionItem,
  type ExtensionImpl,
  type Form,
  type PagedResults,
  type Request,
  type SearchQuery,
  type SearchResultItem,
  type SortingOption,
  type SourceManga,
  type UpdateManager,
} from "@paperback/types";

import MangaDotAdvancedSearchForm from "./forms/search";
import { SettingsForm } from "./forms/settings";
import { DOMAIN, type PageMetadata, type SearchMetadata } from "./models";
import { LogInManager, MangaDotApi, MangaDotInterceptor } from "./network";
import {
  parseChapterPages,
  parseChapters,
  parseMangaInfo,
  parseSearch,
  parseSection,
  type SectionItemType,
} from "./parsers";
import type MangaDotConfig from "./pbconfig";
import { defaultMetadata, Filters, getDiscoverySectionsOrder, getRangeStatus } from "./utils";

export const MangaDotFilters = new Filters();
export class MangaDotExtension implements ExtensionImpl<typeof MangaDotConfig> {
  api = new MangaDotApi();
  globalRateLimiter = new BasicRateLimiter("rateLimiter", {
    numberOfRequests: 5,
    bufferInterval: 1,
    ignoreImages: true,
  });
  loginManager = new LogInManager(this.api);
  mainInterceptor = new MangaDotInterceptor("main");
  cookieStorageInterceptor = new CookieStorageInterceptor({
    storage: "stateManager",
  });

  async initialise(): Promise<void> {
    this.globalRateLimiter.registerInterceptor();
    this.cookieStorageInterceptor.registerInterceptor();
    this.loginManager.loginCookieStorageInterceptor.registerInterceptor();
    this.mainInterceptor.registerInterceptor();
  }

  async getSettingsForm(): Promise<Form> {
    await MangaDotFilters.checkFilters(this.api);
    await this.loginManager.isLoggedInForcedCheck();
    return new SettingsForm(this.api, await Application.getDefaultUserAgent(), this.loginManager);
  }

  async getMangaDetails(mangaId: string): Promise<SourceManga> {
    const mangaInfo = await this.api.getMangaData(mangaId);
    const volumes = (await this.api.getVolumes(mangaId)).map(
      (volume) => `${DOMAIN}${volume.cover_url}`,
    );
    const relations = await this.api.getRelationsList(mangaId);
    const suggestions = await this.api.getSuggestionsList(mangaId);
    return parseMangaInfo(mangaInfo, volumes, relations, suggestions);
  }

  async getChapters(sourceManga: SourceManga): Promise<Chapter[]> {
    const chapters = await this.api.getChapterList(sourceManga.mangaId);
    return parseChapters(chapters, sourceManga);
  }

  async getChapterDetails(chapter: Chapter): Promise<ChapterDetails> {
    const pages = await this.api.getChapterPages(
      chapter.chapterId,
      chapter.sourceManga.mangaId,
      chapter.additionalInfo?.upload,
    );
    return parseChapterPages(pages, chapter);
  }

  async getDiscoverSections(): Promise<DiscoverSection[]> {
    const isLogged = this.loginManager.isLoggedIn();
    const allSections: Record<string, DiscoverSection> = {
      most_viewed: {
        id: "most_viewed",
        title: "Most Viewed",
        type: DiscoverSectionType.featured,
      },
      latest_updates: {
        id: "latest_updates",
        title: "Latest updates",
        type: DiscoverSectionType.chapterUpdates,
      },
      most_tracked: {
        id: "most_tracked",
        title: "Most Tracked Comics",
        type: getRangeStatus() ? DiscoverSectionType.genres : DiscoverSectionType.simpleCarousel,
      },
      top_rated: {
        id: "top_rated",
        title: "Top Rated",
        type: getRangeStatus() ? DiscoverSectionType.genres : DiscoverSectionType.prominentCarousel,
      },
      recently_added: {
        id: "recently_added",
        title: "Recently Added",
        type: getRangeStatus() ? DiscoverSectionType.genres : DiscoverSectionType.simpleCarousel,
      },

      genres: {
        id: "genres",
        title: "Genres",
        type: DiscoverSectionType.genres,
      },
      themes: {
        id: "themes",
        title: "Themes",
        type: DiscoverSectionType.genres,
      },
      demographics: {
        id: "demographics",
        title: "Demographics",
        type: DiscoverSectionType.genres,
      },
      ...(isLogged && {
        for_you: {
          id: "for_you",
          title: "For You",
          type: DiscoverSectionType.simpleCarousel,
        },
      }),
    };
    return getDiscoverySectionsOrder()
      .map((key) => allSections[key.id]!)
      .filter(Boolean);
  }

  async processTitlesForUpdates(
    updateManager: UpdateManager,
    _lastUpdateDate?: Date,
  ): Promise<void> {
    const manga = updateManager.getQueuedItems();
    if (manga.length > 0) {
      await this.api.getMangaData(manga[0]!.mangaId);
    }
  }

  async getDiscoverSectionItems(
    section: DiscoverSection,
    metadata: PageMetadata | undefined,
  ): Promise<PagedResults<DiscoverSectionItem>> {
    await MangaDotFilters.checkFilters(this.api);

    if (section.id === "genres") {
      return this.api.getGenreSection();
    }
    if (section.id === "demographics") {
      return this.api.getDemographicSection();
    }
    if (section.id === "themes") {
      return this.api.getThemesSection();
    }
    if (getRangeStatus()) {
      if (section.id === "most_tracked") {
        return this.api.getRangeSection("most_tracked");
      }
      if (section.id === "top_rated") {
        return this.api.getRangeSection("top_rated");
      }
      if (section.id === "recently_added") {
        return this.api.getRangeSection("recently_added");
      }
    }
    const page = metadata?.page ?? 1;
    const sectionElements = await this.api.getSection(section.id, page);
    const itemTypes: Record<string, SectionItemType> = {
      most_viewed: "featuredCarouselItem",
      latest_updates: "chapterUpdatesCarouselItem",
      most_tracked: "simpleCarouselItem",
      top_rated: "prominentCarouselItem",
      recently_added: "simpleCarouselItem",
      for_you: "simpleCarouselItem",
    };
    return parseSection(sectionElements, page, itemTypes[section.id] ?? "simpleCarouselItem");
  }

  async cloudflareBypassCompleted(
    _request: Request,
    cookies: Cookie[],
    _localStorage: Record<string, string>,
  ): Promise<void> {
    for (const cookie of cookies) {
      if (
        cookie.name.startsWith("cf") ||
        cookie.name.startsWith("_cf") ||
        cookie.name.startsWith("__cf")
      ) {
        this.cookieStorageInterceptor.setCookie(cookie);
      }
    }
  }

  async getAdvancedSearchForm(
    searchQuery: SearchQuery<SearchMetadata>,
  ): Promise<AdvancedSearchForm> {
    await MangaDotFilters.checkFilters(this.api);
    await this.loginManager.isLoggedInForcedCheck();
    return new MangaDotAdvancedSearchForm(searchQuery, this.loginManager);
  }

  async getSearchResults(
    query: SearchQuery<SearchMetadata>,
    metadata: PageMetadata | undefined,
    sortingOption: SortingOption,
  ): Promise<PagedResults<SearchResultItem>> {
    let sorting = sortingOption;
    sorting.id = sorting.id.split(query.title.length > 0 ? "#title" : "#empty")[0]!;
    const page = metadata?.page ?? 1;
    if (query.metadata === undefined) {
      query.metadata = defaultMetadata();
    }
    if (query.metadata.range && query.metadata.sectionName) {
      return this.api.MangaSectionRequestToSearchResponse(
        query.metadata.sectionName,
        query.metadata.range,
      );
    }
    const search = await this.api.getSearch(query, page, sorting);
    return parseSearch(search, metadata);
  }

  async getSortingOptions(query: SearchQuery<SearchMetadata>): Promise<SortingOption[]> {
    const idSuffix = query.title.length > 0 ? "#title" : "";
    let sortingOptions = [
      { id: "latest$desc#empty", label: "Default" },
      { id: "latest$asc", label: "Latest ↑" },
      { id: "latest$desc", label: "Latest ↓" },
      { id: "alphabetical$asc", label: "A-Z" },
      { id: "alphabetical$desc", label: "Z-A" },
      { id: "chapters$asc", label: "Chapters ↑" },
      { id: "chapters$desc", label: "Chapters ↓" },
      { id: "views$asc", label: "Most Viewed ↑" },
      { id: "views$desc", label: "Most Viewed ↓" },
      { id: "tracked$asc", label: "Most tracked ↑" },
      { id: "tracked$desc", label: "Most tracked ↓" },
      { id: "rating$asc", label: "Top Rated ↑" },
      { id: "rating$desc", label: "Top Rated ↓" },
    ];
    if (query.title.length > 0) {
      sortingOptions.unshift({ id: "relevance$desc" + idSuffix, label: "Relevance" });
      sortingOptions = sortingOptions.filter((sort) => {
        return sort.id !== "latest$desc#empty";
      });
    }
    return sortingOptions;
  }
}

export const MangaDot = new MangaDotExtension();
