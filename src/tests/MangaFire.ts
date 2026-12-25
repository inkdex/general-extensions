// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { type TestLogger } from "@paperback/types";

import { MangaFire } from "../MangaFire/main.js";
import sourceInfo from "../MangaFire/pbconfig.js";
import { TestSuite, registerDefaultTests } from "./suite.js";

export async function runTests(logger: TestLogger) {
  const suite = new TestSuite("MangaFire tests", logger);
  registerDefaultTests(suite, MangaFire, sourceInfo, {
    searchResultsProviding: { getSearchResults: false },
    mangaProviding: false,
    chapterProviding: false,
  });

  await suite.run();
}
