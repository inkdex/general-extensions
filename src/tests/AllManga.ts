// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { ContentRating, type SourceManga, type TestLogger } from "@paperback/types";

import { AllManga } from "../AllManga/main.js";
import sourceInfo from "../AllManga/pbconfig.js";
import { TestSuite, registerDefaultTests } from "./suite.js";

const sourceManga: SourceManga = {
  mangaId: "ex9vXC6gWYY9bGkSo",
  mangaInfo: {
    primaryTitle: "One Piece",
    secondaryTitles: [],
    thumbnailUrl: "",
    synopsis: "",
    contentRating: ContentRating.EVERYONE,
  },
};

export async function runTests(logger: TestLogger) {
  const suite = new TestSuite("AllManga tests", logger);

  registerDefaultTests(suite, AllManga, sourceInfo, {
    chapterProviding: { getChapters: [sourceManga], getChapterDetails: false },
  });

  await suite.run();
}
