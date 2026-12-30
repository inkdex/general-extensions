// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Chapter, ContentRating, SortingOption, Tag } from "@paperback/types";

export const DOMAIN = "https://novelarchive.st";
export const API_URL = `${DOMAIN}/api/novels`;

// The genres the website leaves out when it hides adult novels
export const ADULT_GENRES = [
  "adult",
  "smut",
  "mature",
  "erotica",
  "ecchi",
  "hentai",
  "explicit",
  "sexual content",
  "nsfw",
  "r-18",
  "lewd",
  "pornographic",
];

export const MATURE_GENRES = ["mature", "ecchi"];

// The genre list contains categories that the website doesn't treat as genres
export const NON_GENRES = [
  "browse",
  "completed novel",
  "completed novels",
  "latest novel",
  "latest novels",
  "anime & comics",
  "anime and comics",
];

export const SORTING_OPTIONS: SortingOption[] = [
  { id: "recent", label: "Recently Updated" },
  { id: "popular", label: "Popular" },
  { id: "rating", label: "Top Rated" },
  { id: "chapters", label: "Most Chapters" },
];

export const STATUSES: Tag[] = [
  { id: "all", title: "All" },
  { id: "ongoing", title: "Ongoing" },
  { id: "completed", title: "Completed" },
  { id: "hiatus", title: "Hiatus" },
];

export const GENRE_MATCHES: Tag[] = [
  { id: "all", title: "All" },
  { id: "any", title: "Any" },
];

export type GenreStates = Record<string, "included" | "excluded">;

export type SearchMetadata = {
  status: string;
  source: string;
  hideAdult: boolean;
  genreMatch: string;
  genres: GenreStates;
};

export type PageMetadata = {
  page: number;
};

export type Novel = {
  id: string;
  title: string;
  author?: string | null;
  genres?: string | null;
  cover_url?: string | null;
  associated_names?: string[] | null;
  description?: string | null;
  total_chapters?: string | null;
  latest_release?: string | null;
  rating?: number | null;
  rating_count?: number | null;
  views?: string | number | null;
  views_number?: number | null;
  release_status?: string | null;
  // The website's fallback for a missing release status
  ongoing?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  // Only filled in on the details endpoint
  chapter_names?: string[] | null;
};

export type NovelListResponse = {
  novels: Novel[];
  pagination?: { has_next: boolean };
};

export type NovelResponse = {
  novel: Novel;
};

export type RelatedResponse = {
  // "volumes" means that the novel is split over several entries
  type: "related" | "volumes";
  novels: Novel[];
};

export type GenresResponse = {
  genres: { value: string; label: string }[];
};

export type SourcesResponse = {
  sources: { id: string; label?: string | null }[];
};

export type SourceChaptersResponse = {
  chapters: { number: number; title?: string | null }[];
};

export type ChapterResponse = {
  chapter: { content?: string | null };
};

export type SourceChapterResponse = {
  content_html?: string | null;
};

export type ParsedNovel = {
  mangaId: string;
  title: string;
  imageUrl: string;
  subtitle: string | undefined;
  author: string | undefined;
  rating: string | undefined;
  views: string | undefined;
  contentRating: ContentRating;
  genres: string[];
  summary: string;
  chapterCount: number;
  publishDate: Date | undefined;
};

export type ParsedChapter = Omit<Chapter, "sourceManga">;
