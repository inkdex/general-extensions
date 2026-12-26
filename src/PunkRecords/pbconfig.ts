// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { ContentRating, SourceIntents, type ExtensionInfo } from "@paperback/types";

export default {
  name: "PunkRecords",
  description: "Extension pour récupérer le contenu de punkrecordz.com.",
  version: "1.0.0-alpha.3",
  icon: "icon.png",
  language: "fr",
  contentRating: ContentRating.EVERYONE,
  capabilities: [
    SourceIntents.CHAPTER_PROVIDING,
    SourceIntents.DISCOVER_SECTION_PROVIDING,
    SourceIntents.SEARCH_RESULT_PROVIDING,
    SourceIntents.SETTINGS_FORM_PROVIDING,
  ],
  badges: [],
  developers: [
    {
      name: "Finebouche",
      github: "https://github.com/Finebouche",
    },
  ],
} satisfies ExtensionInfo;
