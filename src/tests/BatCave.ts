// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { type TestLogger } from "@paperback/types";

import { BatCave } from "../BatCave/main.js";
import sourceInfo from "../BatCave/pbconfig.js";
import { TestSuite, registerDefaultTests } from "./suite.js";

export async function runTests(logger: TestLogger) {
  const suite = new TestSuite("BatCave tests", logger);
  registerDefaultTests(suite, BatCave, sourceInfo);

  await suite.run();
}
