// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Form } from "@paperback/types";

import { MangaDexSettingsForm } from "./forms";

export async function getSettingsForm(): Promise<Form> {
  return new MangaDexSettingsForm();
}
