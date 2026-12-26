// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { type TestLogger } from "@paperback/types";

import { Webtoon } from "../Webtoon/main.js";
import sourceInfo from "../Webtoon/pbconfig.js";
import { TestSuite, registerDefaultTests } from "./suite.js";

export async function runTests(logger: TestLogger) {
  const suite = new TestSuite("Webtoon tests", logger);
  registerDefaultTests(suite, Webtoon, sourceInfo, {
    searchResultsProviding: { getSearchResults: [{ title: "one" }, undefined, undefined] },
  });

  await suite.run();
}
