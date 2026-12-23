// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  ContentRating,
  type Chapter,
  type SearchResultItem,
  type SourceManga,
  type TagSection,
} from "@paperback/types";

import {
  ADULT_GENRES,
  DOMAIN,
  MATURE_GENRES,
  STATUS_MAP,
  type ChapterItem,
  type TitleDetails,
  type TitleItem,
} from "./models";

export type MangaListItem = SearchResultItem & { updatedAt?: string; rank?: number };

export const parseMangaList = (items: TitleItem[]): MangaListItem[] =>
  items.map((item) => ({
    mangaId: item.id,
    title: item.title,
    imageUrl: posterUrl(item),
    subtitle: item.latest_chapter ? `Ch. ${item.latest_chapter}` : undefined,
    updatedAt: item.chapter_updated_at
      ? new Date(item.chapter_updated_at * 1000).toLocaleDateString()
      : undefined,
    rank: item.rank,
    contentRating: ContentRating.EVERYONE, // List items do not include genres
  }));

const posterUrl = (item: TitleItem): string =>
  item.poster?.large ??
  item.poster?.medium ??
  item.poster?.small ??
  "https://placehold.co/300x420/14161c/6b7080/png/?text=No+Poster";

export const parseMangaDetails = (details: TitleDetails, mangaId: string): SourceManga => {
  const genres = details.genres ?? [];
  const tagGroups: TagSection[] = [
    { key: "genres", items: genres },
    { key: "themes", items: details.themes ?? [] },
  ]
    .filter(({ items }) => items.length > 0)
    .map(({ key, items }) => ({
      id: key,
      title: key[0]!.toUpperCase() + key.slice(1),
      tags: items.map((tag) => ({ id: tag.id.toString(), title: tag.name })),
    }));

  const contentRating = genres.some((genre) => ADULT_GENRES.has(genre.name))
    ? ContentRating.ADULT
    : genres.some((genre) => MATURE_GENRES.has(genre.name))
      ? ContentRating.MATURE
      : ContentRating.EVERYONE;

  return {
    mangaId,
    mangaInfo: {
      primaryTitle: details.title,
      secondaryTitles: details.alt_titles ?? [],
      thumbnailUrl: posterUrl(details),
      synopsis: details.synopsis_html ? stripHtml(details.synopsis_html) : "",
      author: details.authors?.map((author) => author.name).join(", ") || undefined,
      artist: details.artists?.map((artist) => artist.name).join(", ") || undefined,
      rating: details.rating?.average ? details.rating.average / 10 : 0,
      contentRating,
      status: STATUS_MAP[details.status ?? ""] ?? "Unknown",
      tagGroups,
      shareUrl: `${DOMAIN}/title/${details.id}-${details.slug}`,
    },
  };
};

export const parseChapters = (
  items: ChapterItem[],
  sourceManga: SourceManga,
  langCode: string,
): Chapter[] =>
  items.map((item) => ({
    chapterId: item.id,
    title: item.name || undefined,
    sourceManga,
    chapNum: item.number,
    publishDate: item.created_at ? new Date(item.created_at * 1000) : undefined,
    volume: 0, // Site does not provide volume information
    langCode,
  }));

const stripHtml = (html: string): string =>
  Application.decodeHTMLEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .trim(),
  );
