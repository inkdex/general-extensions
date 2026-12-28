// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  ContentRating,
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
  type Tag,
} from "@paperback/types";

import MangaDotAdvancedSearchForm from "./forms/search";
import {
  getChaptersLanguage,
  getDefaultMetadata,
  getDiscoverySectionsOrder,
  getFilters,
  getMultipageStatus,
  getRangeStatus,
  getSectionOrigin,
  getShowAdultStatus,
  SettingsForm,
  updateFilters,
} from "./forms/settings";
import { DOMAIN, RANGE, type PageMetadata, type SearchMetadata } from "./models";
import {
  apiUrl,
  cloudflareCookies,
  isLoggedIn,
  loginCookies,
  makeRequest,
  MangaDotInterceptor,
  rateLimiter,
  refreshLogin,
} from "./network";
import {
  parseChapterPages,
  parseChapters,
  parseMangaDetails,
  parseRangeSection,
  parseRelations,
  parseSearchResults,
  parseSection,
  parseSuggestions,
  parseVolumes,
  type SectionItemType,
} from "./parsers";
import type MangaDotConfig from "./pbconfig";
import { deNormalizeId } from "./utils";

export class MangaDotExtension implements ExtensionImpl<typeof MangaDotConfig> {
  mainInterceptor = new MangaDotInterceptor("main");

  async initialise(): Promise<void> {
    if (isLoggedIn()) {
      await refreshLogin();
    }
    rateLimiter.registerInterceptor();
    cloudflareCookies.registerInterceptor();
    loginCookies.registerInterceptor();
    this.mainInterceptor.registerInterceptor();
  }

  async getSettingsForm(): Promise<Form> {
    await Promise.all([updateFilters(false), refreshLogin()]);
    return new SettingsForm(await Application.getDefaultUserAgent());
  }

  async getMangaDetails(mangaId: string): Promise<SourceManga> {
    const [details, volumes, relations, suggestions] = await Promise.all([
      makeRequest({ url: apiUrl(["api", "manga", mangaId]), method: "GET" }),
      makeRequest({ url: apiUrl(["api", "manga", mangaId, "volumes"]), method: "GET" }),
      makeRequest({ url: apiUrl(["api", "manga", mangaId, "relations"]), method: "GET" }),
      makeRequest({ url: apiUrl(["api", "manga", mangaId, "suggestions"]), method: "GET" }),
    ]);

    const mangaInfo = parseMangaDetails(details);
    return {
      mangaId,
      mangaInfo: {
        ...mangaInfo,
        artworkUrls: [...(mangaInfo.artworkUrls ?? []), ...parseVolumes(volumes)],
        extras: [parseRelations(relations), parseSuggestions(suggestions)],
        shareUrl: `${DOMAIN}/manga/${mangaId}`,
      },
    };
  }

  async getChapters(sourceManga: SourceManga): Promise<Chapter[]> {
    const lang = getChaptersLanguage();
    const body = await makeRequest({
      url: apiUrl(
        ["api", "manga", sourceManga.mangaId, "chapters", "list"],
        lang.length > 0 ? { lang } : {},
      ),
      method: "GET",
    });
    return parseChapters(body).map((chapter) => ({ ...chapter, sourceManga }));
  }

  async getChapterDetails(chapter: Chapter): Promise<ChapterDetails> {
    const mangaId = chapter.sourceManga.mangaId;
    const path = chapter.additionalInfo?.upload === "trusted" ? "uploads" : "chapters";
    const body = await makeRequest({
      url: apiUrl(["api", path, chapter.chapterId, "images"]),
      method: "GET",
      headers: { referer: `${DOMAIN}/manga/${mangaId}` },
    });
    return { id: chapter.chapterId, mangaId, pages: parseChapterPages(body) };
  }

  async getDiscoverSections(): Promise<DiscoverSection[]> {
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
      ...(isLoggedIn() && {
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

  private tagSection(tags: Tag[]): PagedResults<DiscoverSectionItem> {
    return {
      items: tags.map((tag): DiscoverSectionItem => ({
        type: "genresCarouselItem",
        searchQuery: {
          title: "",
          metadata: getDefaultMetadata(tag.id),
        },
        name: tag.title,
        contentRating: ContentRating.EVERYONE,
      })),
    };
  }

  async getDiscoverSectionItems(
    section: DiscoverSection,
    metadata: PageMetadata | undefined,
  ): Promise<PagedResults<DiscoverSectionItem>> {
    await updateFilters(false);

    if (section.id === "genres") {
      return this.tagSection(getFilters().genre);
    }
    if (section.id === "demographics") {
      return this.tagSection(getFilters().demographic);
    }
    if (section.id === "themes") {
      return this.tagSection(getFilters().themeAndContent);
    }
    if (getRangeStatus() && ["most_tracked", "top_rated", "recently_added"].includes(section.id)) {
      // one entry per time range: the search shows the titles of the range
      return {
        items: RANGE.map((range): DiscoverSectionItem => ({
          type: "genresCarouselItem",
          searchQuery: {
            title: "",
            metadata: { range: range.id, sectionName: section.id },
          },
          name: range.title,
          contentRating: ContentRating.EVERYONE,
        })),
      };
    }

    const page = metadata?.page ?? 1;
    const origin = getSectionOrigin();
    const adult = getShowAdultStatus();

    let url: string;
    if (section.id === "most_viewed") {
      url = apiUrl(["api", "search"], {
        page: page.toString(),
        origin,
        sortBy: "views",
        sortOrder: "desc",
        adult,
      });
    } else if (section.id === "for_you") {
      url = apiUrl(["api", "manga", "for-you"], {
        origin,
        adult,
        limit: "100",
        page: page.toString(),
      });
    } else if (section.id === "latest_updates") {
      url = getMultipageStatus()
        ? apiUrl(["api", "manga", "section", "latest-updates"], {
            origin,
            adult,
            page: page.toString(),
          })
        : apiUrl(["api", "manga", "section"], {
            id: "latest_updates",
            origin,
            adult,
            limit: "100",
          });
    } else {
      url = apiUrl(["api", "manga", "section", section.id.replaceAll("_", "-")], {
        origin,
        adult,
        page: page.toString(),
      });
    }

    const itemTypes: Record<string, SectionItemType> = {
      most_viewed: "featuredCarouselItem",
      latest_updates: "chapterUpdatesCarouselItem",
      most_tracked: "simpleCarouselItem",
      top_rated: "prominentCarouselItem",
      recently_added: "simpleCarouselItem",
      for_you: "simpleCarouselItem",
    };
    const body = await makeRequest({ url, method: "GET" });
    const { items, totalPages } = parseSection(body, itemTypes[section.id] ?? "simpleCarouselItem");
    return {
      items,
      metadata: totalPages !== undefined && totalPages > page ? { page: page + 1 } : undefined,
    };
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
        cloudflareCookies.setCookie(cookie);
      }
    }
  }

  async getAdvancedSearchForm(
    searchQuery: SearchQuery<SearchMetadata>,
  ): Promise<AdvancedSearchForm> {
    await Promise.all([updateFilters(false), refreshLogin()]);
    return new MangaDotAdvancedSearchForm(searchQuery);
  }

  async getSearchResults(
    query: SearchQuery<SearchMetadata>,
    metadata: PageMetadata | undefined,
    sortingOption: SortingOption,
  ): Promise<PagedResults<SearchResultItem>> {
    const page = metadata?.page ?? 1;
    const searchMetadata = query.metadata ?? getDefaultMetadata();

    // a time range of a section (see getDiscoverSectionItems): the titles come from the section
    if (searchMetadata.range && searchMetadata.sectionName) {
      const body = await makeRequest({
        url: apiUrl(["api", "manga", "section"], {
          id: searchMetadata.sectionName,
          origin: getSectionOrigin(),
          adult: getShowAdultStatus(),
          range: searchMetadata.range,
          limit: "100",
        }),
        method: "GET",
      });
      return { items: parseRangeSection(body), metadata: undefined };
    }

    const tagQuery = ([id, state]: [string, "included" | "excluded"]) =>
      state === "excluded" ? `-${deNormalizeId(id)}` : deNormalizeId(id);
    const genres = Object.entries({
      ...searchMetadata.genres,
      ...searchMetadata.demographic,
      ...searchMetadata.more,
      ...searchMetadata.themes,
    }).map(tagQuery);
    const tags = Object.entries({ ...searchMetadata.tag }).map(tagQuery);

    const sortId = sortingOption.id.split(query.title.length > 0 ? "#title" : "#empty")[0]!;
    const [sortBy, sortOrder] = sortId.split("$");

    const body = await makeRequest({
      url: apiUrl(["api", "search"], {
        ...(query.title && { search: query.title }),
        page: page.toString(),
        ...(genres.length && { genres: genres.join(",") }),
        ...(tags.length && { tags: tags.join(",") }),
        ...(searchMetadata.origin?.length && {
          origin: searchMetadata.origin.join(",").replaceAll("&", ","),
        }),
        ...(searchMetadata.status?.length && { status: searchMetadata.status }),
        ...(searchMetadata.author?.length && { author: searchMetadata.author.join(",") }),
        ...(searchMetadata.artist?.length && { artist: searchMetadata.artist.join(",") }),
        ...(searchMetadata.chapters?.length && { min_chapters: searchMetadata.chapters }),
        ...(searchMetadata.rating?.length && { min_rating: searchMetadata.rating }),
        ...(searchMetadata.volume?.length && { volumes: searchMetadata.volume }),
        ...(searchMetadata.library?.length && { library: searchMetadata.library }),
        sortBy: sortBy!,
        sortOrder: sortOrder ? sortOrder : "",
        content_rating: searchMetadata.contentRating ?? "",
        adult: searchMetadata.adult ?? getShowAdultStatus(),
      }),
      method: "GET",
    });
    const { items, totalPages } = parseSearchResults(body);
    return { items, metadata: totalPages > page ? { page: page + 1 } : undefined };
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
