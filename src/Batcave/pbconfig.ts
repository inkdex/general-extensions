// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  ContentFormatBadge,
  ContentImageQualityBadge,
  ContentReleaseSpeedBadge,
  ContentSourceBadge,
} from "@inkdex/extension-badges";
import { ContentRating, SourceIntents, type ExtensionInfo } from "@paperback/types";

export default {
  name: "Batcave",
  description: "Extension that pulls content from batcave.biz.",
  version: "1.0.0",
  icon: "icon.png",
  language: "en",
  contentRating: ContentRating.EVERYONE,
  badges: [
    ContentSourceBadge.Aggregator,
    ContentFormatBadge.Comics,
    ContentReleaseSpeedBadge.Simul,
    ContentImageQualityBadge.Best,
  ],
  capabilities: [
    SourceIntents.DISCOVER_SECTION_PROVIDING,
    SourceIntents.SEARCH_RESULT_PROVIDING,
    SourceIntents.CHAPTER_PROVIDING,
    SourceIntents.CLOUDFLARE_BYPASS_PROVIDING,
  ],
  developers: [
    {
      name: "Karrot",
    },
    {
      name: "Yome",
      github: "https://github.com/Guillaume-favier",
    },
  ],
} satisfies ExtensionInfo;
