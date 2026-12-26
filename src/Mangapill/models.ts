// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { JSONObject } from "@paperback/types";

export const DOMAIN = "https://mangapill.com";

export interface SearchMetadata extends JSONObject {
  genres?: string[];
  types?: string[];
  statuses?: string[];
}
