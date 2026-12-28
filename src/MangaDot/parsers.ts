// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  ContentRating,
  type Chapter,
  type DiscoverSectionItem,
  type MangaInfo,
  type MangaInfoRelationSection,
  type SearchResultItem,
  type Tag,
} from "@paperback/types";

import {
  DOMAIN,
  GENRE_CATEGORY,
  type ChapterListResponse,
  type ChapterPagesResponse,
  type GenreFilters,
  type ItemInfo,
  type ItemInfoElements,
  type Languages,
  type MangaData,
  type MangaDataResponse,
  type MangaRelations,
  type MangaSection,
  type MangaSectionItem,
  type MangaSuggestions,
  type Profile,
  type ProfileSettings,
  type SearchResponse,
  type SearchSuggestionsResponse,
  type TagItem,
  type TagsRequest,
  type Volumes,
} from "./models";
import { generateTagElement } from "./utils";

function parseStringArray(value: string[] | string | null): string[] {
  if (value == null) return [];
  if (Array.isArray(value)) {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    return [value];
  }
}

function getArrayAuthor(mangaData: MangaData): string {
  return parseStringArray(mangaData.authors).join(",");
}

function getDate(date: string | null | undefined) {
  if (!date) return new Date();
  return new Date(date.split(".")[0]!.split("+")[0]!.replace(" ", "T"));
}

function getRating(mangaData: MangaData) {
  if (mangaData.is_adult) return ContentRating.ADULT;
  if (mangaData.is_blurworthy) return ContentRating.MATURE;
  switch (mangaData.content_rating) {
    case "safe":
      return ContentRating.EVERYONE;
    case "suggestive":
      return ContentRating.EVERYONE;
    case "erotica":
      return ContentRating.MATURE;
    case "pornographic":
      return ContentRating.ADULT;
    default:
      return ContentRating.EVERYONE;
  }
}

/** The manga ids and the cover urls of the related titles of a manga. */
export function parseRelations(body: string): MangaInfoRelationSection {
  const elements = JSON.parse(body) as MangaRelations;
  const related = (
    list: { id: number; title: string; photo: string }[] | undefined,
    label: string,
  ) =>
    (list ?? []).map((element) => ({
      id: element.id.toString(),
      title: element.title,
      imageUrl: `${DOMAIN}${element.photo}`,
      subtitle: label,
    }));

  return {
    type: "relation",
    id: "relation",
    title: "Relations",
    items: [
      ...related(elements.relations?.prequel, "Prequel"),
      ...related(elements.relations?.sequel, "Sequel"),
    ],
  };
}

export function parseSuggestions(body: string): MangaInfoRelationSection {
  const elements = JSON.parse(body) as MangaSuggestions;
  return {
    type: "relation",
    id: "suggestions",
    title: "Suggestions",
    items: (elements.suggestions ?? []).map((element) => ({
      id: element.id.toString(),
      title: element.title,
      imageUrl: `${DOMAIN}${element.photo}`,
      subtitle: element.title_romanized,
    })),
  };
}

export function parseVolumes(body: string): string[] {
  return (JSON.parse(body) as Volumes[]).map((volume) => `${DOMAIN}${volume.cover_url}`);
}

/** The relations, the suggestions, the volume covers and the share url are added by the caller. */
export function parseMangaDetails(body: string): Omit<MangaInfo, "shareUrl" | "extras"> {
  const manga = (JSON.parse(body) as MangaDataResponse).manga;
  if (!manga?.title) throw new Error("No title found in the details of the manga");

  return {
    thumbnailUrl: `${DOMAIN}${manga.photo}`,
    synopsis: manga.description,
    primaryTitle: manga.title,
    secondaryTitles: parseStringArray(manga.alt_titles),
    isWebtoon: manga.is_longstrip ? manga.is_longstrip : false,
    contentRating: getRating(manga),
    status: manga.status,
    artist: parseStringArray(manga.artists).join(","),
    author: getArrayAuthor(manga),
    bannerUrl: manga.banner_image != null ? `${DOMAIN}${manga.banner_image}` : undefined,
    artworkUrls: manga.banner_image != null ? [`${DOMAIN}${manga.banner_image}`] : [],
    rating: manga.avg_rating ? manga.avg_rating / 10 : 0,
    tagGroups: [
      {
        id: "genres",
        title: "Genres",
        tags: manga.genres.map((genre) => generateTagElement(genre)),
      },
    ],
  };
}

/** `sourceManga` is added by the caller. */
export function parseChapters(body: string): Omit<Chapter, "sourceManga">[] {
  return (JSON.parse(body) as ChapterListResponse[]).map((chapter) => ({
    chapterId: chapter.id.toString(),
    langCode: chapter.language,
    chapNum: chapter.chapter_number ?? 0,
    title: chapter.chapter_title,
    version: chapter.group_name,
    volume: chapter.volume_number ?? 0,
    sortingIndex: chapter.chapter_number ?? 0,
    publishDate: getDate(chapter.date_added),
    creationDate: getDate(chapter.date_added),
    additionalInfo: { upload: chapter.uploader_upload_status?.toString() ?? "" },
  }));
}

/** The caller compares `totalPages` with the page it requested. */
export function parseSearchResults(body: string): {
  items: SearchResultItem[];
  totalPages: number;
} {
  const results = JSON.parse(body) as SearchResponse;
  return {
    items: results.manga_list.map((result) => ({
      mangaId: result.id.toString(),
      title: result.title,
      subtitle: getArrayAuthor(result),
      imageUrl: `${DOMAIN}${result.photo}`,
      contentRating: getRating(result),
    })),
    totalPages: results.pagination.total_pages,
  };
}

export function parseChapterPages(body: string): string[] {
  const pages = JSON.parse(body) as ChapterPagesResponse;
  if (!pages?.images || !Array.isArray(pages.images)) {
    throw new Error("No images found in the chapter");
  }
  return pages.images.map((image) => `${DOMAIN}${image.url}`);
}

/** The most tracked / top rated / recently added titles of a time range. */
export function parseRangeSection(body: string): SearchResultItem[] {
  return (JSON.parse(body) as MangaSection).items.map((manga) => ({
    mangaId: manga.id.toString(),
    title: manga.title,
    subtitle: `Ch. ${manga.chapter_count} | ★ ${manga.avg_rating}`,
    imageUrl: `${DOMAIN}${manga.photo}`,
    contentRating: manga.is_blurworthy ? ContentRating.ADULT : ContentRating.EVERYONE,
  }));
}

export type SectionItemType =
  | "simpleCarouselItem"
  | "chapterUpdatesCarouselItem"
  | "prominentCarouselItem"
  | "featuredCarouselItem";

/**
 * The response of a section is a search response or a list of items. `totalPages` is only known
 * for the first one: the caller compares it with the page it requested.
 */
export function parseSection(
  body: string,
  type: SectionItemType,
): { items: DiscoverSectionItem[]; totalPages?: number } {
  const sectionElements = JSON.parse(body) as SearchResponse | MangaSection;

  let sectionItems: MangaData[] | MangaSectionItem[] = [];
  const isMangaData = "manga_list" in sectionElements;
  if (isMangaData) {
    sectionItems = sectionElements.manga_list;
  }
  if ("items" in sectionElements) {
    sectionItems = sectionElements.items;
  }

  const items = sectionItems.map((item): DiscoverSectionItem => {
    const base = {
      mangaId: item.id.toString(),
      title: item.title,
      imageUrl: `${DOMAIN}${item.photo}`,
      contentRating: isMangaData
        ? getRating(item as MangaData)
        : item.is_blurworthy
          ? ContentRating.ADULT
          : ContentRating.EVERYONE,
    };
    const ratingItem: ItemInfo = {
      symbol: "star.fill",
      text: `${item.avg_rating}`,
    };

    const status: ItemInfo = {
      symbol: "book.fill",
      text: `${item.status}`,
    };

    let itemInfoElements: ItemInfoElements | undefined = undefined;

    if (item.avg_rating != null && item.status) {
      itemInfoElements = [ratingItem, status];
    } else if (item.avg_rating != null) {
      itemInfoElements = [ratingItem];
    } else if (item.status) {
      itemInfoElements = [status];
    }
    switch (type) {
      case "chapterUpdatesCarouselItem":
        return {
          ...base,
          type,
          subtitle: isMangaData
            ? getArrayAuthor(item as MangaData)
            : `Ch. ${item.latest_chapter_number} | ★ ${item.avg_rating}`,
          chapterId: item.latest_chapter_number ?? "",
          publishDate: getDate(item.last_chapter_date),
        };
      case "featuredCarouselItem":
        return {
          ...base,
          type,
          supertitle: isMangaData
            ? getArrayAuthor(item as MangaData)
            : `Ch. ${item.latest_chapter_number} | ★ ${item.avg_rating}`,
          summary: isMangaData ? (item as MangaData).description : "",
          infoItems: itemInfoElements,
        };
      case "prominentCarouselItem":
        return {
          ...base,
          type,
          subtitle: isMangaData
            ? getArrayAuthor(item as MangaData)
            : `Ch. ${item.latest_chapter_number} | ★ ${item.avg_rating}`,
        };
      default:
        return {
          ...base,
          type: "simpleCarouselItem",
          subtitle: isMangaData
            ? getArrayAuthor(item as MangaData)
            : `Ch. ${item.latest_chapter_number} | ★ ${item.avg_rating}`,
        };
    }
  });

  return {
    items,
    totalPages: isMangaData ? sectionElements.pagination.total_pages : undefined,
  };
}

/** The genres of the website, sorted and grouped by category. */
export function parseGenres(body: string): Omit<GenreFilters, "language"> {
  const genres = JSON.parse(body) as string[];
  genres.sort((a, b) => a.localeCompare(b));

  const grouped: Omit<GenreFilters, "language"> = {
    demographic: [],
    genre: [],
    themeAndContent: [],
    more: [],
  };
  for (const genre of genres) {
    switch (GENRE_CATEGORY[genre]) {
      case "Demographic":
        grouped.demographic.push(generateTagElement(genre));
        break;
      case "Genre":
        grouped.genre.push(generateTagElement(genre));
        break;
      case "Theme & content":
        grouped.themeAndContent.push(generateTagElement(genre));
        break;
      default:
        grouped.more.push(generateTagElement(genre));
        break;
    }
  }
  return grouped;
}

/** The languages of the chapters, with "All" (empty id) first. */
export function parseLanguages(body: string): Tag[] {
  const languages = (JSON.parse(body) as Languages).languages;
  return [
    { id: "", title: "All" },
    ...languages.map((language): Tag => ({ id: language.code, title: language.name })),
  ];
}

/** The tags of the website grouped by the name of their category. */
export function parseTagCatalog(body: string): Record<string, TagItem[]> {
  const catalog = JSON.parse(body) as TagsRequest;
  const categories = catalog.categories ?? [];

  const grouped: Record<string, TagItem[]> = { Genres: [] };
  for (const category of categories) {
    grouped[category] = [];
  }
  for (const [, name, , categoryIndex, seriesCount, isAdult] of catalog.terms ?? []) {
    let categoryName = "Other";
    if (categoryIndex === -1) {
      categoryName = "Genres";
    } else if (typeof categoryIndex === "number" && categories[categoryIndex]) {
      categoryName = categories[categoryIndex];
    }
    (grouped[categoryName] ??= []).push({
      name,
      series_count: seriesCount,
      is_adult: Boolean(isAdult),
    });
  }
  return grouped;
}

/** The username of the logged in account, or undefined when nobody is logged in. */
export function parseProfile(body: string): string | undefined {
  const username = (JSON.parse(body) as Partial<Profile> | null)?.profile?.username;
  return username && username.length > 0 ? username : undefined;
}

/** The tags the account chose to hide. */
export function parseProfileSettings(body: string): string[] {
  return (JSON.parse(body) as ProfileSettings).hidden_terms;
}

/** The names suggested for an author or an artist search. */
export function parsePeopleSuggestions(body: string): string[] {
  return (JSON.parse(body) as SearchSuggestionsResponse).suggestions;
}
