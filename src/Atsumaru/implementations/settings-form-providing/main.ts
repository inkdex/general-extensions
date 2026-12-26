// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { SettingsFormProviding } from "@paperback/types";
import type { Form } from "@paperback/types";

import { AtsuComicType } from "../shared/models";
import type { AtsuContentRating, AtsuContentType } from "../shared/models";
import { AtsumaruSettingsForm } from "./forms";
import { DEFAULT_CONTENT_RATINGS, DEFAULT_CONTENT_TYPES } from "./models";

const ADULT_MODE_STATE_KEY = "atsumaru-show-adult";
const CONTENT_RATINGS_STATE_KEY = "atsumaru-content-ratings";
const CONTENT_TYPES_STATE_KEY = "atsumaru-content-types";

export function getAdultMode(): boolean {
  return (Application.getState(ADULT_MODE_STATE_KEY) as boolean | undefined) ?? false;
}

export function setAdultMode(value: boolean): void {
  Application.setState(value, ADULT_MODE_STATE_KEY);
}

export function getContentRatings(): AtsuContentRating[] {
  return (
    (Application.getState(CONTENT_RATINGS_STATE_KEY) as AtsuContentRating[] | undefined) ??
    DEFAULT_CONTENT_RATINGS
  );
}

export function setContentRatings(value: AtsuContentRating[]): void {
  Application.setState(value, CONTENT_RATINGS_STATE_KEY);
}

export function getContentTypes(): AtsuContentType[] {
  const stored = Application.getState(CONTENT_TYPES_STATE_KEY) as AtsuContentType[] | undefined;
  if (!stored) return DEFAULT_CONTENT_TYPES;

  // Older builds stored the misspelled "Manwha" id. Normalize it so it matches
  // the API spelling ("Manhwa") used everywhere else.
  return (stored as string[]).map((type) =>
    type === "Manwha" ? AtsuComicType.Manhwa : (type as AtsuContentType),
  );
}

export function setContentTypes(value: AtsuContentType[]): void {
  Application.setState(value, CONTENT_TYPES_STATE_KEY);
}

export class SettingsFormProvider implements SettingsFormProviding {
  async getSettingsForm(): Promise<Form> {
    return new AtsumaruSettingsForm();
  }
}
