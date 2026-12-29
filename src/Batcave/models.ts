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

// Discovery sections share the homepage; keep its response briefly so
// Popular, New Comics and Genres don't fetch it separately.
export const DISCOVERY_CACHE_MS = 60_000;

export interface Metadata extends JSONObject {
  genreUrl?: string;
  genres?: Record<string, "included" | "excluded">;
  nextPageUrl?: string;
  collectedIds?: string[];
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

export const GENRES: Genre[] = [
  { id: "https://batcave.biz/genres/Action", value: "Action" },
  { id: "https://batcave.biz/genres/Adventure", value: "Adventure" },
  { id: "https://batcave.biz/genres/Anthology", value: "Anthology" },
  {
    id: "https://batcave.biz/genres/Anthropomorphic",
    value: "Anthropomorphic",
  },
  { id: "https://batcave.biz/genres/Biography", value: "Biography" },
  { id: "https://batcave.biz/genres/Children", value: "Children" },
  { id: "https://batcave.biz/genres/Comedy", value: "Comedy" },
  { id: "https://batcave.biz/genres/Crime", value: "Crime" },
  { id: "https://batcave.biz/genres/Drama", value: "Drama" },
  { id: "https://batcave.biz/genres/Family", value: "Family" },
  { id: "https://batcave.biz/genres/Fantasy", value: "Fantasy" },
  { id: "https://batcave.biz/genres/Fighting", value: "Fighting" },
  {
    id: "https://batcave.biz/genres/Graphic%20Novels",
    value: "Graphic Novels",
  },
  { id: "https://batcave.biz/genres/Historical", value: "Historical" },
  { id: "https://batcave.biz/genres/Horror", value: "Horror" },
  {
    id: "https://batcave.biz/genres/Leading%20Ladies",
    value: "Leading Ladies",
  },
  { id: "https://batcave.biz/genres/LGBTQ", value: "LGBTQ" },
  { id: "https://batcave.biz/genres/Literature", value: "Literature" },
  { id: "https://batcave.biz/genres/Manga", value: "Manga" },
  {
    id: "https://batcave.biz/genres/Martial%20Arts",
    value: "Martial Arts",
  },
  { id: "https://batcave.biz/genres/Mature", value: "Mature" },
  { id: "https://batcave.biz/genres/Military", value: "Military" },
  { id: "https://batcave.biz/genres/Mini-Series", value: "Mini-Series" },
  {
    id: "https://batcave.biz/genres/Movies%20%26amp%3B%20TV",
    value: "Movies & TV",
  },
  { id: "https://batcave.biz/genres/Music", value: "Music" },
  { id: "https://batcave.biz/genres/Mystery", value: "Mystery" },
  { id: "https://batcave.biz/genres/Mythology", value: "Mythology" },
  { id: "https://batcave.biz/genres/Personal", value: "Personal" },
  { id: "https://batcave.biz/genres/Political", value: "Political" },
  {
    id: "https://batcave.biz/genres/Post-Apocalyptic",
    value: "Post-Apocalyptic",
  },
  {
    id: "https://batcave.biz/genres/Psychological",
    value: "Psychological",
  },
  { id: "https://batcave.biz/genres/Pulp", value: "Pulp" },
  { id: "https://batcave.biz/genres/Religious", value: "Religious" },
  { id: "https://batcave.biz/genres/Robots", value: "Robots" },
  { id: "https://batcave.biz/genres/Romance", value: "Romance" },
  { id: "https://batcave.biz/genres/School%20Life", value: "School Life" },
  { id: "https://batcave.biz/genres/Sci-Fi", value: "Sci-Fi" },
  {
    id: "https://batcave.biz/genres/Slice%20of%20Life",
    value: "Slice of Life",
  },
  { id: "https://batcave.biz/genres/Sport", value: "Sport" },
  { id: "https://batcave.biz/genres/Spy", value: "Spy" },
  { id: "https://batcave.biz/genres/Superhero", value: "Superhero" },
  { id: "https://batcave.biz/genres/Supernatural", value: "Supernatural" },
  { id: "https://batcave.biz/genres/Suspense", value: "Suspense" },
  { id: "https://batcave.biz/genres/Thriller", value: "Thriller" },
  { id: "https://batcave.biz/genres/Vampires", value: "Vampires" },
  { id: "https://batcave.biz/genres/Video%20Games", value: "Video Games" },
  { id: "https://batcave.biz/genres/War", value: "War" },
  { id: "https://batcave.biz/genres/Western", value: "Western" },
  { id: "https://batcave.biz/genres/Zombies", value: "Zombies" },
];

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
