// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  AdvancedSearchForm,
  LabelRow,
  Section,
  TriStateSelectRow,
  type FormSectionElement,
  type SearchQuery,
} from "@paperback/types";

import type { Genre, Metadata } from "./models";

export class BatCaveAdvancedSearchForm extends AdvancedSearchForm {
  private genres: Record<string, "included" | "excluded">;
  private readonly hasTitle: boolean;
  private readonly genreOptions: { id: string; title: string }[];

  constructor(searchQuery: SearchQuery<Metadata>, genres: Genre[]) {
    super();
    this.genreOptions = genres.map((genre) => ({ id: genre.id, title: genre.value }));
    this.genres = { ...searchQuery.metadata?.genres };

    if (Object.keys(this.genres).length === 0 && searchQuery.metadata?.genreUrl) {
      const slug = decodeURIComponent(
        searchQuery.metadata.genreUrl.split("/").filter(Boolean).pop() ?? "",
      )
        .replace(/&amp;/g, "&")
        .toLowerCase();
      const matched = genres.find((genre) => genre.value.toLowerCase() === slug);
      if (matched) this.genres[matched.id] = "included";
    }

    this.hasTitle = searchQuery.title.trim().length > 0;
  }

  override getSections(): FormSectionElement<unknown>[] {
    if (this.hasTitle) {
      return [
        Section("info", [
          LabelRow("genreUnavailable", {
            title: "Genre browsing unavailable while searching by title",
            subtitle: "Clear the search field to browse by genre.",
          }),
        ]),
      ];
    }

    return [
      Section("genres", [
        TriStateSelectRow("genres", {
          title: "Genres",
          layout: "list",
          value: this.genres,
          items: this.genreOptions,
          allowExclusion: true,
          allowEmptySelection: true,
          onValueChange: Application.Selector(
            this as BatCaveAdvancedSearchForm,
            "handleGenresChange",
          ),
        }),
      ]),
    ];
  }

  async handleGenresChange(value: Record<string, "included" | "excluded">): Promise<void> {
    this.genres = value;
  }

  override getSearchQueryMetadata(): Metadata {
    const selected: Record<string, "included" | "excluded"> = {};

    for (const [id, state] of Object.entries(this.genres)) {
      if (
        (state === "included" || state === "excluded") &&
        this.genreOptions.some((genre) => genre.id === id)
      ) {
        selected[id] = state;
      }
    }

    // Genre filters are standalone catalogue listings, so they are only
    // applied by getSearchResults when the search title is empty.
    return Object.keys(selected).length > 0 ? { genres: selected } : {};
  }
}
