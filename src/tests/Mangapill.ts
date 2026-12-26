// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { type TestLogger } from "@paperback/types";

import { Mangapill } from "../Mangapill/main.js";
import sourceInfo from "../Mangapill/pbconfig.js";
import { TestSuite, registerDefaultTests } from "./suite.js";

export async function runTests(logger: TestLogger) {
  const suite = new TestSuite("Mangapill tests", logger);
  registerDefaultTests(suite, Mangapill, sourceInfo, {
    searchResultsProviding: { getSearchResults: [{ title: "one" }, undefined, undefined] },
  });

  await suite.run();
}
