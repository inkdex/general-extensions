// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { Form, Section, ToggleRow, type FormSectionElement } from "@paperback/types";

import { PUNK_RECORDS_STATE_KEYS } from "./models";

export class PunkRecordsSettingsForm extends Form {
  override getSections(): FormSectionElement<unknown>[] {
    return [
      Section("browse", [
        ToggleRow("show-catalogue-on-home", {
          title: "Afficher le catalogue sur l'accueil",
          subtitle: "Desactivez-le si la page d'accueil devient trop lourde a charger.",
          value: Application.getState(PUNK_RECORDS_STATE_KEYS.ShowCatalogueOnHome) !== false,
          onValueChange: Application.Selector(
            this as PunkRecordsSettingsForm,
            "handleShowCatalogueOnHomeChange",
          ),
        }),
      ]),
    ];
  }

  async handleShowCatalogueOnHomeChange(value: boolean): Promise<void> {
    Application.setState(value, PUNK_RECORDS_STATE_KEYS.ShowCatalogueOnHome);
    Application.invalidateDiscoverSections();
  }
}
