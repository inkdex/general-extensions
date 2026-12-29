// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { type TestLogger } from "@paperback/types";

import { Batcave } from "../Batcave/main.js";
import sourceInfo from "../Batcave/pbconfig.js";
import { TestSuite, registerDefaultTests } from "./suite.js";

export async function runTests(logger: TestLogger) {
  const suite = new TestSuite("Batcave tests", logger);
  registerDefaultTests(suite, Batcave, sourceInfo);

  await suite.run();
}
