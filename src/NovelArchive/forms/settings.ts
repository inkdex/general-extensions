// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  closureSelector,
  Form,
  Section,
  ToggleRow,
  TriStateSelectRow,
  type FormSectionElement,
  type Tag,
} from "@paperback/types";

import { type GenreStates } from "../models";

export function getHideAdultNovels(): boolean {
  return (Application.getState("novelarchive_hide_adult") as boolean | undefined) ?? true;
}

export function setHideAdultNovels(value: boolean): void {
  Application.setState(value, "novelarchive_hide_adult");
}

export function getHideMtl(): boolean {
  return (Application.getState("novelarchive_hide_mtl") as boolean | undefined) ?? false;
}

export function setHideMtl(value: boolean): void {
  Application.setState(value, "novelarchive_hide_mtl");
}

export function getDefaultGenres(): GenreStates {
  return (Application.getState("novelarchive_default_genres") as GenreStates | undefined) ?? {};
}

export function setDefaultGenres(value: GenreStates): void {
  Application.setState(value, "novelarchive_default_genres");
}

export class SettingsForm extends Form {
  private readonly genres: Tag[];

  constructor(genres: Tag[]) {
    super();
    this.genres = genres;
  }

  override getSections(): FormSectionElement<unknown>[] {
    return [
      Section(
        {
          id: "browse",
          footer: "Applies to Discover and search. Genres picked in a search replace the defaults.",
        },
        [
          ToggleRow("hideAdultNovels", {
            title: "Hide Adult Novels",
            value: getHideAdultNovels(),
            onValueChange: closureSelector(this, "hideAdultNovels", async (value) => {
              setHideAdultNovels(value);
              Application.invalidateDiscoverSections();
              this.reloadForm();
            }),
          }),
          ToggleRow("hideMtl", {
            title: "Hide MTL",
            subtitle: "Hides novels and chapters with MTL in their title",
            value: getHideMtl(),
            onValueChange: closureSelector(this, "hideMtl", async (value) => {
              setHideMtl(value);
              Application.invalidateDiscoverSections();
              this.reloadForm();
            }),
          }),
          TriStateSelectRow("defaultGenres", {
            title: "Default Genres",
            layout: "flow",
            value: getDefaultGenres(),
            items: this.genres,
            allowExclusion: true,
            allowEmptySelection: true,
            onValueChange: closureSelector(this, "defaultGenres", async (value) => {
              setDefaultGenres(value);
              Application.invalidateDiscoverSections();
              this.reloadForm();
            }),
          }),
        ],
      ),
    ];
  }
}
