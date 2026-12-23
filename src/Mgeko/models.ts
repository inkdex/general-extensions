// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

export type PageMetadata = {
  page?: number;
  completed?: boolean;
};

export type SearchMetadata = {
  genres?: { [id: string]: "included" | "excluded" };
  status?: string;
  type?: string;
  setChapterCount?: boolean;
  minChapters?: number;
  maxChapters?: number;
};

export type BrowseResult = {
  results_html: string;
  page: number;
  num_pages: number;
};

export type ComicCard = {
  mangaId: string;
  title: string;
  imageUrl: string;
  rating: string;
  views: string;
  badge: string;
};

export type SectionType = "featuredCarouselItem" | "simpleCarouselItem" | "prominentCarouselItem";

export const DOMAIN = "https://www.mgeko.cc";
