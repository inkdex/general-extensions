// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { type TestLogger } from "@paperback/types";

import { MangaFox } from "../MangaFox/main.js";
import sourceInfo from "../MangaFox/pbconfig.js";
import { TestSuite, registerDefaultTests } from "./suite.js";

export async function runTests(logger: TestLogger) {
  const suite = new TestSuite("MangaFox tests", logger);
  registerDefaultTests(suite, MangaFox, sourceInfo, {
    searchResultsProviding: { getSearchResults: [{ title: "one" }, undefined, undefined] },
  });

  await suite.run();
}
