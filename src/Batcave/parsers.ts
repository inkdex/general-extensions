// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  ContentRating,
  type FeaturedCarouselItem,
  type MangaInfo,
  type SearchResultItem,
  type SimpleCarouselItem,
  type TagSection,
} from "@paperback/types";
import * as cheerio from "cheerio";
import type { CheerioAPI } from "cheerio";

import {
  DOMAIN,
  type ChapterDetailsResponse,
  type ChaptersResponse,
  type Genre,
  type ParsedChapter,
  type ReaderPageData,
} from "./models";
import { parseMangaId } from "./utils";

function absoluteUrl(raw: string | undefined): string {
  const url = (raw ?? "").replace(/\\\//g, "/").trim();
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("//")) return `https:${url}`;
  return `${DOMAIN}/${url.replace(/^\/+/, "")}`;
}

function paginatedNextUrl($: CheerioAPI): string | undefined {
  const currentPage = parseInt($(".pagination__pages > span").first().text()) || 1;
  let href: string | undefined;

  $(".pagination__pages > a").each((_, el) => {
    const pageNum = parseInt($(el).text());
    if (!href && !Number.isNaN(pageNum) && pageNum > currentPage) {
      href = $(el).attr("href");
    }
  });
  return href ? absoluteUrl(href) : undefined;
}

function linkUrl($: CheerioAPI, selector: string): string | undefined {
  const href = $(selector).attr("href");
  return href ? absoluteUrl(href) : undefined;
}

export function parseGenres(body: string): Genre[] {
  const $ = cheerio.load(body);
  const genres: Genre[] = [];

  $('a[href*="/genres/"]').each((_, element) => {
    const link = $(element);
    const href = link.attr("href");
    const value = link.text().trim();
    const id = absoluteUrl(href);
    if (id && value && !genres.some((genre) => genre.id === id)) {
      genres.push({ id, value });
    }
  });

  return genres;
}

function createSimpleCarouselItem(
  mangaId: string,
  image: string,
  title: string,
  subtitle: string,
): SimpleCarouselItem {
  return {
    type: "simpleCarouselItem",
    mangaId: mangaId,
    imageUrl: image,
    title: title,
    subtitle: subtitle,
    metadata: undefined,
  };
}

export function parseSearchResults(body: string): {
  items: SearchResultItem[];
  nextPageUrl: string | undefined;
} {
  const $ = cheerio.load(body);
  const items: SearchResultItem[] = [];

  $(".readed").each((_, element) => {
    const unit = $(element);
    const infoLink = unit.find(".readed__title a");
    const title = infoLink.text().trim();
    const imgEl = unit.find(".readed__img img");
    const image = absoluteUrl(imgEl.attr("data-src") || imgEl.attr("src"));
    const mangaId = parseMangaId(infoLink.attr("href"));
    const latestChapterText = unit.find(".readed__info li:last-child").text().trim();
    const latestChapter = latestChapterText
      .replace("Last issue:", "")
      .trim()
      .replace(/.*#(\d+).*/, "#$1");

    if (!mangaId) return;

    items.push({
      mangaId: mangaId,
      imageUrl: image,
      title: title,
      subtitle: latestChapter,
      metadata: undefined,
    });
  });

  return { items, nextPageUrl: paginatedNextUrl($) };
}

export function parseCatalogueSection(body: string): {
  items: SimpleCarouselItem[];
  nextPageUrl: string | undefined;
} {
  const $ = cheerio.load(body);
  const items: SimpleCarouselItem[] = [];

  $("#dle-content .readed").each((_, element) => {
    const unit = $(element);
    const infoLink = unit.find(".readed__title a");
    const title = infoLink.text().trim();
    const imgEl = unit.find(".readed__img img");
    const image = absoluteUrl(imgEl.attr("data-src") || imgEl.attr("src"));
    const mangaId = parseMangaId(infoLink.attr("href"));
    const latestChapterText = unit.find(".readed__info li:last-child").text().trim();
    const latestChapter = latestChapterText.replace("Last issue:", "").trim();

    if (title && mangaId) {
      items.push(createSimpleCarouselItem(mangaId, image, title, latestChapter));
    }
  });

  return { items, nextPageUrl: paginatedNextUrl($) };
}

export function parsePopularSection(body: string): {
  items: FeaturedCarouselItem[];
  nextPageUrl: string | undefined;
} {
  const $ = cheerio.load(body);
  const items: FeaturedCarouselItem[] = [];

  $(".poster.grid-item").each((_, element) => {
    const unit = $(element);
    const title = unit.find(".poster__title").text().trim();
    const imgEl = unit.find(".poster__img img");
    const image = absoluteUrl(imgEl.attr("data-src") || imgEl.attr("src"));
    const mangaId = parseMangaId(unit.attr("href"));
    const rating = unit.find(".poster__label--rate").text().trim();

    if (title && mangaId) {
      items.push({
        mangaId: mangaId,
        imageUrl: image,
        title: title,
        supertitle: `Rating: ${rating}`,
        type: "featuredCarouselItem",
      });
    }
  });

  return {
    items,
    nextPageUrl: linkUrl($, ".panel-page-number .page-blue + a"),
  };
}

export function parseNewComicsSection(body: string): {
  items: SimpleCarouselItem[];
  nextPageUrl: string | undefined;
} {
  const $ = cheerio.load(body);
  const items: SimpleCarouselItem[] = [];

  $("#content-load .latest.grid-item").each((_, element) => {
    const unit = $(element);
    const title = unit.find(".latest__title a").clone().children().remove().end().text().trim();
    const imgEl = unit.find(".latest__img img");
    const image = absoluteUrl(imgEl.attr("data-src") || imgEl.attr("src"));
    const mangaId = parseMangaId(unit.find(".latest__title a").attr("href"));
    const latestChapter = unit.find(".latest__chapter a").text().trim();

    if (title && mangaId) {
      items.push(createSimpleCarouselItem(mangaId, image, title, latestChapter));
    }
  });

  return {
    items,
    nextPageUrl: linkUrl($, ".pagination__btn-loader a"),
  };
}

export function parseMangaDetails(body: string): MangaInfo {
  const $ = cheerio.load(body);

  const primaryTitle = $("h1").first().text().trim();
  if (!primaryTitle) throw new Error("No title found on the details page");

  const image = absoluteUrl($(".page__poster img").attr("src"));
  const description = $(".page__text").text().trim();

  const ratingMatch = /(\d+(\.\d+)?)/.exec($(".page__poster-rating-score").first().text());
  const ratingText = ratingMatch?.[1];
  const rating = ratingText ? parseFloat(ratingText) : 0;

  const statusText = $(".page__list li")
    .filter((_, el) => $(el).text().includes("Release type"))
    .first()
    .text()
    .toLowerCase();

  const status = statusText.includes("completed")
    ? "COMPLETED"
    : statusText.includes("ongoing")
      ? "ONGOING"
      : "UNKNOWN";

  const tags: TagSection[] = [];
  const genres: string[] = [];

  $(".page__tags a").each((_, element) => {
    genres.push($(element).text().trim());
  });

  if (genres.length > 0) {
    tags.push({
      id: "genres",
      title: "Genres",
      tags: genres.map((genre) => ({
        id: genre.toLowerCase().replace(/[^a-z0-9]/g, ""),
        title: genre,
      })),
    });
  }

  return {
    primaryTitle: primaryTitle,
    secondaryTitles: [],
    thumbnailUrl: image,
    synopsis: description,
    rating: rating,
    contentRating: ContentRating.EVERYONE,
    status: status,
    tagGroups: tags,
  };
}

export function parseChapters(body: string): ParsedChapter[] {
  const $ = cheerio.load(body);
  const chapters: ParsedChapter[] = [];

  const chapterScript =
    $(".page__chapters-list script")
      .filter((_, el) => {
        const content = $(el).html();
        return content ? content.includes("__DATA__") : false;
      })
      .first()
      .html() ?? "";

  const jsonMatch = chapterScript.match(/window\.__DATA__\s*=\s*({[\s\S]*?});/);
  const jsonData = jsonMatch?.[1];
  if (!jsonData) throw new Error("No chapter data found on the chapters page");

  const parsedData = JSON.parse(jsonData) as ChaptersResponse;

  for (const chapter of parsedData.chapters ?? []) {
    if (!chapter.id || typeof chapter.id !== "number") {
      throw new Error("Invalid chapter data: missing chapter id");
    }

    let publishDate: Date | undefined;
    const dateMatch = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec((chapter.date ?? "").trim());
    if (dateMatch) {
      const [, day = "", month = "", year = ""] = dateMatch;
      publishDate = new Date(`${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`);
    }

    chapters.push({
      chapterId: chapter.id.toString(),
      title: chapter.title?.trim() || `Chapter ${chapter.posi}`,
      chapNum: chapter.posi,
      publishDate: publishDate,
      volume: 0,
    });
  }

  return chapters;
}

export function parseReaderPage(body: string): ReaderPageData {
  const jsonMatch = body.match(/window\.__DATA__\s*=\s*(\{[\s\S]*?\});/);
  const jsonData = jsonMatch?.[1];
  if (!jsonData) throw new Error("No reader data found on the reader page");

  const parsed = JSON.parse(jsonData) as ReaderPageData;
  const images = (parsed.images ?? []).map(absoluteUrl);
  const pages = parsed.pages;

  return {
    rk: parsed.rk,
    rv: parsed.rv,
    rp: parsed.rp,
    pages: pages,
    images: typeof pages === "number" && pages > 0 ? images.slice(0, pages) : images,
  };
}

export function parseChapterDetails(body: string): string[] {
  const parsed = JSON.parse(body) as ChapterDetailsResponse;

  if (parsed.success === false) {
    throw new Error(parsed.error ?? "Chapter data request was rejected");
  }

  const images = parsed.data?.images;
  if (!images || images.length === 0) {
    throw new Error("No pages found in the chapter data");
  }

  const pages = parsed.data?.pages;
  const normalized = images.map(absoluteUrl);
  return typeof pages === "number" && pages > 0 ? normalized.slice(0, pages) : normalized;
}
