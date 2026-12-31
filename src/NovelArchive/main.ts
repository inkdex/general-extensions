// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  ContentRating,
  DiscoverSectionType,
  URL,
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
} from "@paperback/types";

import { getDefaultSearch, SearchForm } from "./forms/search";
import { getDefaultGenres, getHideAdultNovels, getHideMtl, SettingsForm } from "./forms/settings";
import {
  ADULT_GENRES,
  API_URL,
  SORTING_OPTIONS,
  type PageMetadata,
  type ParsedNovel,
  type SearchMetadata,
} from "./models";
import { cookieStorageInterceptor, mainInterceptor, mainRateLimiter, makeRequest } from "./network";
import {
  buildChapterHtml,
  filterGenres,
  isMtl,
  parseChapterDetails,
  parseChapters,
  parseContentRating,
  parseFeed,
  parseGenres,
  parseMangaDetails,
  parseNovelList,
  parseRelatedNovels,
  parseSourceChapterDetails,
  parseSourceChapters,
  parseSources,
} from "./parsers";
import type pbconfig from "./pbconfig";

export class NovelArchiveExtension implements ExtensionImpl<typeof pbconfig> {
  async initialise(): Promise<void> {
    mainRateLimiter.registerInterceptor();
    cookieStorageInterceptor.registerInterceptor();
    mainInterceptor.registerInterceptor();
  }

  async cloudflareBypassCompleted(
    _request: Request,
    cookies: Cookie[],
    _localStorage: Record<string, string>,
  ): Promise<void> {
    for (const cookie of cookies) {
      if (/^_{0,2}cf/.test(cookie.name)) cookieStorageInterceptor.setCookie(cookie);
    }
  }

  async getSettingsForm(): Promise<Form> {
    return new SettingsForm(
      parseGenres(await makeRequest({ url: `${API_URL}/genres`, method: "GET" })),
    );
  }

  async getDiscoverSections(): Promise<DiscoverSection[]> {
    // The IDs match the feeds and sorting options of the website
    return [
      { id: "trending", title: "Trending", type: DiscoverSectionType.featured },
      { id: "rating", title: "Top Rated", type: DiscoverSectionType.simpleCarousel },
      { id: "recent", title: "Recently Added", type: DiscoverSectionType.simpleCarousel },
      { id: "recently-updated", title: "Latest Updates", type: DiscoverSectionType.chapterUpdates },
      { id: "editors-choice", title: "Editor's Choice", type: DiscoverSectionType.featured },
      { id: "genres", title: "Genres", type: DiscoverSectionType.genres },
    ];
  }

  async getDiscoverSectionItems(
    section: DiscoverSection,
    metadata: PageMetadata | undefined,
  ): Promise<PagedResults<DiscoverSectionItem>> {
    switch (section.id) {
      case "genres": {
        const body = await makeRequest({ url: `${API_URL}/genres`, method: "GET" });
        const hiddenGenres = Object.fromEntries(
          Object.entries(getDefaultGenres()).filter(([, state]) => state === "excluded"),
        );
        return {
          items: parseGenres(body)
            .map((genre): DiscoverSectionItem => ({
              type: "genresCarouselItem",
              name: genre.title,
              searchQuery: {
                title: "",
                metadata: {
                  ...getDefaultSearch(),
                  genres: { ...hiddenGenres, [genre.id]: "included" },
                },
              },
              contentRating: parseContentRating([genre.title]),
            }))
            .filter(
              (item) => !getHideAdultNovels() || item.contentRating === ContentRating.EVERYONE,
            ),
        };
      }
      case "trending":
      case "editors-choice": {
        const body = await makeRequest({ url: `${API_URL}/${section.id}?limit=50`, method: "GET" });
        return {
          items: parseFeed(body).map((novel) => {
            const isTrending = section.id === "trending";
            const rating = novel.rating && ({ symbol: "star.fill", text: novel.rating } as const);
            const detail = isTrending
              ? novel.author && ({ symbol: "person.fill", text: novel.author } as const)
              : novel.views && ({ symbol: "eye.fill", text: novel.views } as const);

            return {
              type: "featuredCarouselItem",
              mangaId: novel.mangaId,
              title: novel.title,
              imageUrl: novel.imageUrl,
              supertitle: isTrending ? novel.genres.slice(0, 3).join(", ") : novel.author,
              summary: novel.summary,
              infoItems:
                rating && detail
                  ? [rating, detail]
                  : rating
                    ? [rating]
                    : detail
                      ? [detail]
                      : undefined,
              contentRating: novel.contentRating,
            };
          }),
        };
      }
      case "recently-updated": {
        const body = await makeRequest({ url: `${API_URL}/${section.id}?limit=50`, method: "GET" });
        return {
          items: parseFeed(body)
            .filter((novel) => novel.chapterCount > 0)
            .map((novel) => ({
              type: "chapterUpdatesCarouselItem",
              mangaId: novel.mangaId,
              // The website's chapters are numbered by position, so the last one is the newest
              chapterId: String(novel.chapterCount),
              title: novel.title,
              subtitle: novel.subtitle,
              imageUrl: novel.imageUrl,
              publishDate: novel.publishDate,
              contentRating: novel.contentRating,
            })),
        };
      }
      default: {
        const { novels, metadata: nextPage } = await this.getLibraryPage(
          metadata?.page ?? 1,
          section.id,
        );
        return {
          items: novels.map((novel) => ({
            type: "simpleCarouselItem",
            mangaId: novel.mangaId,
            title: novel.title,
            subtitle: novel.subtitle,
            imageUrl: novel.imageUrl,
            contentRating: novel.contentRating,
          })),
          metadata: nextPage,
        };
      }
    }
  }

  async getAdvancedSearchForm(query: SearchQuery<SearchMetadata>): Promise<AdvancedSearchForm> {
    const [genres, sources] = await Promise.all([
      makeRequest({ url: `${API_URL}/genres`, method: "GET" }),
      makeRequest({ url: `${API_URL}/source-list`, method: "GET" }),
    ]);
    return new SearchForm(query.metadata, parseGenres(genres), parseSources(sources));
  }

  async getSortingOptions(): Promise<SortingOption[]> {
    return SORTING_OPTIONS;
  }

  async getSearchResults(
    query: SearchQuery<SearchMetadata>,
    metadata: PageMetadata | undefined,
    sortingOption?: SortingOption,
  ): Promise<PagedResults<SearchResultItem>> {
    // A pasted link to a novel or its reader opens that novel
    const linkedId =
      /novelarchive\.(?:cc|st)\/(?:novel|reader)\?(?:.*&)?(?:id|novel)=([^&#]+)/.exec(
        query.title,
      )?.[1];
    if (linkedId) {
      const mangaInfo = parseMangaDetails(
        await makeRequest({ url: `${API_URL}/${linkedId}`, method: "GET" }),
      );
      return {
        items: [
          {
            mangaId: linkedId,
            title: mangaInfo.primaryTitle,
            imageUrl: mangaInfo.thumbnailUrl,
            contentRating: mangaInfo.contentRating,
          },
        ],
      };
    }

    const { novels, metadata: nextPage } = await this.getLibraryPage(
      metadata?.page ?? 1,
      sortingOption?.id ?? "recent",
      query,
    );
    return {
      items: novels.map((novel) => ({
        mangaId: novel.mangaId,
        title: novel.title,
        subtitle: novel.subtitle,
        imageUrl: novel.imageUrl,
        contentRating: novel.contentRating,
      })),
      metadata: nextPage,
    };
  }

  // Discover sections and search use the same library on the website
  private async getLibraryPage(
    page: number,
    sort: string,
    query?: SearchQuery<SearchMetadata>,
  ): Promise<{ novels: ParsedNovel[]; metadata: PageMetadata | undefined }> {
    const search = { ...getDefaultSearch(), ...query?.metadata };
    const included = filterGenres(search.genres, "included");
    const excluded = filterGenres(search.genres, "excluded");
    if (search.hideAdult) excluded.push(...ADULT_GENRES);

    const url = new URL(API_URL).setQueryItem("page", String(page)).setQueryItem("per_page", "30");
    const title = query?.title.trim();
    if (title) url.setQueryItem("search", title).setQueryItem("fuzzy", "1");
    // The website doesn't send the values it uses by default
    if (sort !== "recent") url.setQueryItem("sort", sort);
    if (search.status !== "all") url.setQueryItem("status", search.status);
    if (search.source !== "all") url.setQueryItem("source", search.source);
    if (search.genreMatch !== "all") url.setQueryItem("genre_match", search.genreMatch);
    if (included.length > 0) url.setQueryItem("genres_include", included.join(","));
    if (excluded.length > 0) url.setQueryItem("genres_exclude", excluded.join(","));

    const { novels, hasNextPage } = parseNovelList(
      await makeRequest({ url: url.toString(), method: "GET" }),
    );
    // Searching for MTL still finds it
    const hideMtl = getHideMtl() && !isMtl(title ?? "");
    return {
      novels: novels.filter((novel) => !hideMtl || !isMtl(novel.title)),
      metadata: hasNextPage ? { page: page + 1 } : undefined,
    };
  }

  async getMangaDetails(mangaId: string): Promise<SourceManga> {
    const novelUrl = `${API_URL}/${mangaId}`;
    const [novel, related] = await Promise.all([
      makeRequest({ url: novelUrl, method: "GET" }),
      makeRequest({ url: `${novelUrl}/related`, method: "GET" }),
    ]);

    return {
      mangaId,
      mangaInfo: { ...parseMangaDetails(novel), extras: parseRelatedNovels(related) },
    };
  }

  async getChapters(sourceManga: SourceManga): Promise<Chapter[]> {
    const novelUrl = `${API_URL}/${sourceManga.mangaId}`;
    const [novel, sources] = await Promise.all([
      makeRequest({ url: novelUrl, method: "GET" }),
      makeRequest({ url: `${novelUrl}/sources`, method: "GET" }),
    ]);

    const sourceChapters = await Promise.all(
      parseSources(sources).map(async (source) => {
        const body = await makeRequest({
          url: `${novelUrl}/sources/${source.id}/chapters`,
          method: "GET",
        });
        return parseSourceChapters(body).map((chapter) => ({
          ...chapter,
          chapterId: `${source.id}:${chapter.chapterId}`,
          version: source.title,
        }));
      }),
    );

    return [
      ...parseChapters(novel).map((chapter) => ({ ...chapter, version: "Novel Archive" })),
      ...sourceChapters.flat(),
    ]
      .filter((chapter) => !getHideMtl() || !isMtl(chapter.title ?? ""))
      .sort((a, b) => a.chapNum - b.chapNum)
      .map((chapter, sortingIndex) => ({ ...chapter, sourceManga, sortingIndex }));
  }

  async getChapterDetails(chapter: Chapter): Promise<ChapterDetails> {
    const mangaId = chapter.sourceManga.mangaId;
    const [source, number] = chapter.chapterId.split(":");

    let content: string;
    if (number) {
      const url = `${API_URL}/${mangaId}/sources/${source}/chapters/${number}`;
      content = parseSourceChapterDetails(await makeRequest({ url, method: "GET" }));
    } else {
      const url = `${API_URL}/${mangaId}/chapters/${source}?prefetch=1`;
      content = parseChapterDetails(await makeRequest({ url, method: "GET" }));
    }

    return {
      type: "html",
      id: chapter.chapterId,
      mangaId,
      html: buildChapterHtml(content, chapter.title),
    };
  }
}

export const NovelArchive = new NovelArchiveExtension();
