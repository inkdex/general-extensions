// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

function getState<T>(key: string, defaultValue: T): T {
  return (Application.getState(key) as T | undefined) ?? defaultValue;
}

export { getState };
