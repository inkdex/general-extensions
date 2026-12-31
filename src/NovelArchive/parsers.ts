// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  ContentRating,
  URL,
  type MangaInfo,
  type MangaInfoExtra,
  type Tag,
} from "@paperback/types";
import * as cheerio from "cheerio";

import { getDefaultGenres, getHideAdultNovels, getHideMtl } from "./forms/settings";
import {
  ADULT_GENRES,
  DOMAIN,
  MATURE_GENRES,
  NON_GENRES,
  type ChapterResponse,
  type GenresResponse,
  type GenreStates,
  type Novel,
  type NovelListResponse,
  type NovelResponse,
  type ParsedChapter,
  type ParsedNovel,
  type RelatedResponse,
  type SourceChapterResponse,
  type SourceChaptersResponse,
  type SourcesResponse,
} from "./models";

// The app rejects IDs with characters outside this set, and genres such as "r*pe" have them
export function toGenreId(genre: string): string {
  return genre
    .toLowerCase()
    .replace(/[^a-zA-Z0-9._\-@()[\]?#+=/&:]/gu, (char) =>
      encodeURIComponent(char).replace(
        /^[!'*~]$/,
        `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    );
}

export function filterGenres(genres: GenreStates, state: "included" | "excluded"): string[] {
  return Object.entries(genres)
    .filter((entry) => entry[1] === state)
    .map(([id]) => decodeURIComponent(id));
}

export function parseContentRating(genres: string[]): ContentRating {
  const adultGenres = genres.filter((genre) => ADULT_GENRES.includes(genre.toLowerCase()));
  if (adultGenres.length === 0) return ContentRating.EVERYONE;

  return adultGenres.every((genre) => MATURE_GENRES.includes(genre.toLowerCase()))
    ? ContentRating.MATURE
    : ContentRating.ADULT;
}

export function isMtl(title: string): boolean {
  return /\bmtl\b/i.test(title);
}

function parseNovelGenres(novel: Novel): string[] {
  const genres = (novel.genres ?? "").split(",").map((genre) => genre.trim());

  return genres.filter(
    (genre, index) =>
      genre !== "" &&
      !NON_GENRES.includes(genre.toLowerCase()) &&
      genres.findIndex((other) => other.toLowerCase() === genre.toLowerCase()) === index,
  );
}

function parseAuthor(novel: Novel): string | undefined {
  return novel.author && novel.author !== "Unknown" ? novel.author : undefined;
}

function parseViews(novel: Novel): string | undefined {
  const views = novel.views_number || Number(novel.views);
  return views
    ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(views)
    : undefined;
}

function toAbsoluteUrl(url: string): string {
  return /^[a-z]+:/i.test(url) ? url : new URL(`${DOMAIN}/`).update(url).toString();
}

// "Chapter 2 - 2: The Joy of Being" has the number 2 and the title "The Joy of Being"
function parseChapterName(name: string): {
  chapNum: number | undefined;
  title: string | undefined;
} {
  const match =
    /^(?:chapter|chap|ch|episode|ep)\.?\s*(\d+(?:\.\d+)?)\s*[-:–.]?\s*/i.exec(name) ??
    /^(\d+(?:\.\d+)?)\s*[-:–.]\s+/.exec(name) ??
    // Some names are missing their number, such as ": 107th Huizong"
    /^[-:–.\s]+/.exec(name);
  const number = match?.[1];
  const title = name.slice(match?.[0].length ?? 0);
  const repeated = /^(\d+(?:\.\d+)?)\s*[-:–.]\s*/.exec(title);

  return {
    chapNum: number ? Number(number) : undefined,
    // Some titles only repeat the number
    title: /^[\d.]*$/.test(title)
      ? undefined
      : repeated && repeated[1] === number
        ? title.slice(repeated[0].length)
        : title,
  };
}

export function parseNovelList(body: string): { novels: ParsedNovel[]; hasNextPage: boolean } {
  const { novels, pagination } = JSON.parse(body) as NovelListResponse;

  return {
    novels: novels.map((novel) => {
      if (!novel.id || !novel.title) throw new Error("Novel without an ID or title in the list");

      const genres = parseNovelGenres(novel);
      const chapterCount = Number(novel.total_chapters) || 0;
      const rating = novel.rating ? novel.rating.toFixed(1) : undefined;
      // The latest release is sometimes a time, such as "9 hours ago", instead of a chapter
      const latestChapter = /\b(?:chapter|chap|ch|episode|ep)\.?\s*#?\s*(\d[\d,]*(?:\.\d+)?)/i
        .exec(novel.latest_release ?? "")?.[1]
        ?.replaceAll(",", "");

      return {
        mangaId: novel.id,
        title: novel.title,
        imageUrl: toAbsoluteUrl(novel.cover_url || `/api/novels/${novel.id}/cover`),
        subtitle:
          [
            latestChapter ? `Ch. ${latestChapter}` : chapterCount && `${chapterCount} Chapters`,
            rating && `★ ${rating}`,
          ]
            .filter(Boolean)
            .join(" • ") || undefined,
        author: parseAuthor(novel),
        rating,
        views: parseViews(novel),
        contentRating: parseContentRating(genres),
        genres,
        summary: novel.description ?? "",
        chapterCount,
        publishDate: novel.updated_at ? new Date(novel.updated_at) : undefined,
      };
    }),
    hasNextPage: pagination?.has_next ?? false,
  };
}

// The website doesn't filter its feeds and related novels, so the settings are applied here
function parseVisibleNovels(body: string): ParsedNovel[] {
  const excluded = filterGenres(getDefaultGenres(), "excluded");
  if (getHideAdultNovels()) excluded.push(...ADULT_GENRES);

  return parseNovelList(body).novels.filter(
    (novel) =>
      !(getHideMtl() && isMtl(novel.title)) &&
      !novel.genres.some((genre) => excluded.includes(genre.toLowerCase())),
  );
}

export function parseFeed(body: string): ParsedNovel[] {
  const included = filterGenres(getDefaultGenres(), "included");

  return parseVisibleNovels(body).filter((novel) => {
    const genres = novel.genres.map((genre) => genre.toLowerCase());
    return included.every((genre) => genres.includes(genre));
  });
}

export function parseRelatedNovels(body: string): MangaInfoExtra[] {
  const { type } = JSON.parse(body) as RelatedResponse;
  const items = parseVisibleNovels(body).map((novel) => ({
    id: novel.mangaId,
    title: novel.title,
    imageUrl: novel.imageUrl,
    subtitle: novel.subtitle,
  }));
  if (items.length === 0) return [];

  // The website uses the same titles
  const title = type === "volumes" ? "Related" : "Related Novels";
  return [{ type: "relation", id: "related", title, items }];
}

export function parseMangaDetails(body: string): MangaInfo {
  const { novel } = JSON.parse(body) as NovelResponse;

  if (!novel.title) throw new Error("No title found in the novel details");

  const genres = parseNovelGenres(novel);
  const status = novel.release_status || novel.ongoing || undefined;
  const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
  const additionalInfo = {
    Chapters: Number(novel.total_chapters) ? novel.total_chapters : undefined,
    Views: parseViews(novel),
    Ratings: novel.rating_count ? String(novel.rating_count) : undefined,
    Added: novel.created_at && dateFormat.format(new Date(novel.created_at)),
    Updated: novel.updated_at && dateFormat.format(new Date(novel.updated_at)),
  };
  return {
    primaryTitle: novel.title,
    secondaryTitles: [...new Set(novel.associated_names?.map((title) => title.trim()))].filter(
      (title) => title && title !== novel.title,
    ),
    thumbnailUrl: toAbsoluteUrl(novel.cover_url || `/api/novels/${novel.id}/cover`),
    synopsis: novel.description ?? "",
    author: parseAuthor(novel),
    status: status
      ?.toLowerCase()
      .replaceAll("_", " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase()),
    rating: novel.rating ? novel.rating / 5 : undefined,
    contentRating: parseContentRating(genres),
    contentType: "novel",
    tagGroups: [
      {
        id: "genres",
        title: "Genres",
        tags: genres.map((genre) => ({ id: toGenreId(genre), title: genre })),
      },
    ],
    additionalInfo: Object.fromEntries(
      Object.entries(additionalInfo).filter((entry): entry is [string, string] => !!entry[1]),
    ),
    shareUrl: `${DOMAIN}/novel?id=${novel.id}`,
  };
}

export function parseChapters(body: string): ParsedChapter[] {
  const { novel } = JSON.parse(body) as NovelResponse;

  // Some novels have fewer names than chapters, or none at all
  const names = novel.chapter_names ?? [];
  const length = Math.max(names.length, Number(novel.total_chapters) || 0);

  return Array.from({ length }, (_, index) => {
    const { chapNum, title } = parseChapterName(names[index] ?? "");
    return {
      // The reader uses the position, even when the name has a different number
      chapterId: String(index + 1),
      chapNum: chapNum ?? index + 1,
      title,
      langCode: "en",
      volume: 0,
    };
  });
}

export function parseSources(body: string): Tag[] {
  const { sources } = JSON.parse(body) as SourcesResponse;
  return sources.map((source) => ({ id: source.id, title: source.label || source.id }));
}

export function parseSourceChapters(body: string): ParsedChapter[] {
  const { chapters } = JSON.parse(body) as SourceChaptersResponse;

  return chapters.map((chapter) => {
    const { chapNum, title } = parseChapterName(chapter.title ?? "");
    return {
      chapterId: String(chapter.number),
      chapNum: chapNum ?? chapter.number,
      title,
      langCode: "en",
      volume: 0,
    };
  });
}

export function parseGenres(body: string): Tag[] {
  const { genres } = JSON.parse(body) as GenresResponse;

  return genres
    .filter((genre) => !NON_GENRES.includes(genre.value.toLowerCase()))
    .map((genre) => ({
      id: toGenreId(genre.value),
      title: genre.label,
    }));
}

export function parseChapterDetails(body: string): string {
  const { chapter } = JSON.parse(body) as ChapterResponse;

  // The website's own copies are plain text
  const $ = cheerio.load("", null, false);
  for (const line of (chapter.content ?? "").split(/\n+/)) {
    if (line.trim()) $.root().append($("<p></p>").text(line.trim()));
  }

  return toXhtml($);
}

export function parseSourceChapterDetails(body: string): string {
  const { content_html } = JSON.parse(body) as SourceChapterResponse;

  const $ = cheerio.load(repairEncoding(content_html ?? ""), null, false);
  $("script, style").remove();
  $("img[src]").each((_, image) => {
    $(image).attr("src", toAbsoluteUrl($(image).attr("src")!));
  });

  return toXhtml($);
}

function toXhtml($: cheerio.CheerioAPI): string {
  const text = $.root().text().trim();
  // The website also counts a copy that only says it wasn't found as missing
  const isMissing = !text || (text.length < 60 && /not\s+found|does\s+not\s+exist/i.test(text));
  if (isMissing && $("img").length === 0) throw new Error("No text found for this chapter");
  // Some chapters were saved while the original website asked for a security check
  if (/Security Check Required\s*Please complete the security check/i.test(text)) {
    throw new Error("The website has a security check instead of the text of this chapter");
  }

  // The reader needs XHTML, which closes tags such as <br>
  return $.html({ xml: true });
}

// The website shows the chapter's title above its text, which some sources already contain
export function buildChapterHtml(content: string, title: string | undefined): string {
  const heading =
    title && !/<h[12][\s>]/i.test(content) ? cheerio.load("<h2></h2>", null, false) : undefined;
  heading?.("h2").text(title ?? "");
  return `<html xmlns="http://www.w3.org/1999/xhtml"><head></head><body>${heading?.html({ xml: true }) ?? ""}${content}</body></html>`;
}

// Some sources have UTF-8 text that was read as Latin-1, such as "â€™" instead of "’"
function repairEncoding(text: string): string {
  return text.replace(/[\u0080-\u00ff]+/g, (characters) => {
    const bytes = Uint8Array.from(characters, (character) => character.charCodeAt(0));
    // Text that isn't UTF-8 decodes to undefined in the app, and is kept as it is
    const decoded = Application.arrayBufferToUTF8String(bytes.buffer) as string | undefined;
    return decoded && !decoded.includes("\ufffd") ? decoded : characters;
  });
}
