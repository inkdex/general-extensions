// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  ContentFormatBadge,
  ContentReleaseSpeedBadge,
  ContentSourceBadge,
  ContentTranslationBadge,
} from "@inkdex/extension-badges";
import { ContentRating, SourceIntents, type ExtensionInfo } from "@paperback/types";

export default {
  name: "NovelArchive",
  description: "Extension that pulls content from novelarchive.st.",
  version: "1.0.0",
  icon: "icon.png",
  language: "en",
  contentRating: ContentRating.EVERYONE,
  capabilities: [
    SourceIntents.CHAPTER_PROVIDING,
    SourceIntents.CLOUDFLARE_BYPASS_PROVIDING,
    SourceIntents.DISCOVER_SECTION_PROVIDING,
    SourceIntents.SEARCH_RESULT_PROVIDING,
    SourceIntents.SETTINGS_FORM_PROVIDING,
  ],
  badges: [
    ContentFormatBadge.Novel,
    ContentFormatBadge.LightNovel,
    ContentFormatBadge.WebNovel,
    ContentReleaseSpeedBadge.Fast,
    ContentSourceBadge.Aggregator,
    ContentTranslationBadge.Good,
  ],
  developers: [
    {
      name: "Popmango",
      github: "https://github.com/PoppingMangoSources",
    },
  ],
} satisfies ExtensionInfo;
