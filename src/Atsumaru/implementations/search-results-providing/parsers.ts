// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { SearchQuery } from "@paperback/types";
import type { SearchFilterValue } from "@paperback/types/lib/compat/0.8";

import { HOME_SECTION_METADATA_ID } from "../shared/models";
import type { ExtractedFilters, HomeTimeframe } from "../shared/models";

export const readHomeSectionSelection = (
  filters: SearchFilterValue[] | undefined,
): { endpoint: "mostBookmarked" | "mostTalkedAbout"; timeframe: HomeTimeframe } | undefined => {
  const value = filters?.find((filter) => filter.id === HOME_SECTION_METADATA_ID)?.value;
  if (typeof value !== "string") return undefined;

  const [endpoint, timeframe, extra] = value.split(":");
  if (
    extra !== undefined ||
    (endpoint !== "mostBookmarked" && endpoint !== "mostTalkedAbout") ||
    (timeframe !== "daily" &&
      timeframe !== "weekly" &&
      timeframe !== "monthly" &&
      timeframe !== "all")
  ) {
    return undefined;
  }

  return { endpoint, timeframe };
};

export function sanitizeMinChapters(value: string): string {
  return value.replace(/\D/g, "");
}

export function extractSearchFilters(query: SearchQuery<SearchFilterValue[]>): ExtractedFilters {
  const includedTags: string[] = [];
  const excludedTags: string[] = [];
  const selectedTypes: string[] = [];
  const selectedStatuses: string[] = [];
  const selectedYears: number[] = [];

  // extract tags
  const tagsFilter = query.metadata?.find((f) => f.id === "tags");
  if (tagsFilter?.value && typeof tagsFilter.value === "object") {
    const tagValue = tagsFilter.value as Record<string, string>;
    Object.entries(tagValue).forEach(([id, status]) => {
      if (status === "included") includedTags.push(id);
      if (status === "excluded") excludedTags.push(id);
    });
  }

  // extract types
  const typesFilter = query.metadata?.find((f) => f.id === "types");
  if (typesFilter?.value && typeof typesFilter.value === "object") {
    const typeValue = typesFilter.value as Record<string, string>;
    Object.keys(typeValue).forEach((id) => {
      if (typeValue[id] === "included") selectedTypes.push(id);
    });
  }

  // extract statuses
  const statusesFilter = query.metadata?.find((f) => f.id === "statuses");
  if (statusesFilter?.value && typeof statusesFilter.value === "object") {
    const statusValue = statusesFilter.value as Record<string, string>;
    Object.keys(statusValue).forEach((id) => {
      if (statusValue[id] === "included") selectedStatuses.push(id);
    });
  }

  const yearsFilter = query.metadata?.find((f) => f.id === "years");
  if (yearsFilter?.value && typeof yearsFilter.value === "object") {
    const yearValue = yearsFilter.value as Record<string, string>;
    Object.keys(yearValue).forEach((id) => {
      const year = Number(id);
      if (yearValue[id] === "included" && Number.isFinite(year)) selectedYears.push(year);
    });
  }

  const minChaptersFilter = query.metadata?.find((f) => f.id === "minChapters");
  const minChaptersText =
    typeof minChaptersFilter?.value === "string"
      ? sanitizeMinChapters(minChaptersFilter.value)
      : "";
  const minChaptersValue = /^\d+$/.test(minChaptersText) ? Number(minChaptersText) : null;
  const minChapters =
    minChaptersValue !== null && Number.isFinite(minChaptersValue) && minChaptersValue > 0
      ? minChaptersValue
      : null;

  const officialTranslationFilter = query.metadata?.find((f) => f.id === "officialTranslation");
  const officialTranslation = officialTranslationFilter?.value === "true";

  return {
    includedTags,
    excludedTags,
    selectedTypes,
    selectedStatuses,
    selectedYears,
    minChapters,
    officialTranslation,
  };
}
