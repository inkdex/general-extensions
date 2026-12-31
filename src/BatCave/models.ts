// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import type {
  Chapter,
  DiscoverSectionItem,
  GenresCarouselItem,
  JSONObject,
} from "@paperback/types";

export const DOMAIN = "https://batcave.biz";

export interface Metadata extends JSONObject {
  genreUrl?: string;
  genres?: Record<string, "included" | "excluded">;
  nextPageUrl?: string;
}

export type DiscoverItem = Exclude<DiscoverSectionItem, GenresCarouselItem>;

export interface ChapterData {
  id: number;
  title?: string;
  posi: number;
  date?: string;
}

export interface ChaptersResponse {
  chapters?: ChapterData[];
}

export interface ChapterDetailsResponse {
  success?: boolean;
  error?: string;
  data?: { images?: string[]; pages?: number };
}

export interface ReaderPageData {
  rk?: string;
  rv?: number;
  rp?: string;
  pages?: number;
  images?: string[];
}

export type ParsedChapter = Omit<Chapter, "sourceManga" | "langCode">;

export interface Genre {
  id: string;
  value: string;
}

export const GENRE_FILTERS: Genre[] = [
  { id: "1", value: "Action" },
  { id: "2", value: "Adventure" },
  { id: "3", value: "Anthology" },
  { id: "4", value: "Anthropomorphic" },
  { id: "5", value: "Biography" },
  { id: "6", value: "Children" },
  { id: "7", value: "Comedy" },
  { id: "8", value: "Crime" },
  { id: "9", value: "Drama" },
  { id: "10", value: "Family" },
  { id: "11", value: "Fantasy" },
  { id: "12", value: "Fighting" },
  { id: "13", value: "Graphic Novels" },
  { id: "14", value: "Historical" },
  { id: "15", value: "Horror" },
  { id: "16", value: "Leading Ladies" },
  { id: "17", value: "LGBTQ" },
  { id: "18", value: "Literature" },
  { id: "19", value: "Manga" },
  { id: "20", value: "Martial Arts" },
  { id: "21", value: "Mature" },
  { id: "22", value: "Military" },
  { id: "23", value: "Mini-Series" },
  { id: "24", value: "Movies & TV" },
  { id: "25", value: "Music" },
  { id: "26", value: "Mystery" },
  { id: "27", value: "Mythology" },
  { id: "28", value: "Personal" },
  { id: "29", value: "Political" },
  { id: "30", value: "Post-Apocalyptic" },
  { id: "31", value: "Psychological" },
  { id: "32", value: "Pulp" },
  { id: "33", value: "Religious" },
  { id: "34", value: "Robots" },
  { id: "35", value: "Romance" },
  { id: "50", value: "Satire" },
  { id: "36", value: "School Life" },
  { id: "37", value: "Sci-Fi" },
  { id: "38", value: "Slice of Life" },
  { id: "39", value: "Sport" },
  { id: "40", value: "Spy" },
  { id: "41", value: "Superhero" },
  { id: "42", value: "Supernatural" },
  { id: "43", value: "Suspense" },
  { id: "51", value: "Teen" },
  { id: "44", value: "Thriller" },
  { id: "45", value: "Vampires" },
  { id: "46", value: "Video Games" },
  { id: "47", value: "War" },
  { id: "48", value: "Western" },
  { id: "49", value: "Zombies" },
];
