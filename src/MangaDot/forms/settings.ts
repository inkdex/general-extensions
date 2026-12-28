// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  ButtonRow,
  EditSection,
  Form,
  FormConfirmationError,
  LabelRow,
  MenuRow,
  NavigationRow,
  Section,
  SelectRow,
  ToggleRow,
  WebViewRow,
  type Cookie,
  type FormItemElement,
  type FormSectionElement,
} from "@paperback/types";

import {
  ADULT_FILTER,
  DOMAIN,
  discoverySections,
  FILTERS_CACHE_SECONDS,
  ORIGIN,
  type GenreFilters,
  type SearchMetadata,
  type SectionOrderItem,
  type TagItem,
} from "../models";
import { apiUrl, getUsername, isLoggedIn, logIn, logOut, makeRequest } from "../network";
import { parseGenres, parseLanguages, parseProfileSettings, parseTagCatalog } from "../parsers";
import { deNormalizeId, normalizeId } from "../utils";

// The keys of the saved state are the ones of the previous versions: do not change them.

export function getSectionContentTypes(): string[] {
  return (Application.getState("section_content_type") as string[] | undefined) ?? [""];
}

export function setSectionContentTypes(value: string[]): void {
  Application.setState(value, "section_content_type");
}

/** The content types of the sections as the `origin` query parameter of the API. */
export function getSectionOrigin(): string {
  return getSectionContentTypes().join(",").replaceAll("&", ",");
}

export function getChaptersLanguage(): string[] {
  return (Application.getState("chapters_lang") as string[] | undefined) ?? [""];
}

export function setChaptersLanguage(value: string[]): void {
  Application.setState(value, "chapters_lang");
}

/** "0" (no), "1" (yes) or "both". */
export function getShowAdultStatus(): string {
  return (Application.getState("show_adult_content") as string | undefined) ?? "0";
}

export function setShowAdultStatus(value: string): void {
  Application.setState(value, "show_adult_content");
}

export function getRangeStatus(): boolean {
  return (Application.getState("range_type") as boolean | undefined) ?? false;
}

export function setRangeStatus(value: boolean): void {
  Application.setState(value, "range_type");
}

export function getMultipageStatus(): boolean {
  return (Application.getState("multipage_section") as boolean | undefined) ?? false;
}

export function setMultipageStatus(value: boolean): void {
  Application.setState(value, "multipage_section");
}

export function getDiscoverySectionsOrder(): SectionOrderItem[] {
  return [
    ...((Application.getState("sections") as SectionOrderItem[] | undefined) ?? discoverySections),
  ];
}

export function setDiscoverySectionsOrder(value: SectionOrderItem[]): void {
  Application.setState(value, "sections");
}

export function getDeletedDiscoverySections(): SectionOrderItem[] {
  return (Application.getState("deleted_sections") as SectionOrderItem[] | undefined) ?? [];
}

export function setDeletedDiscoverySections(value: SectionOrderItem[]): void {
  Application.setState(value, "deleted_sections");
}

export function getDefaultMetadata(genre: string = ""): SearchMetadata {
  return {
    genres: genre.length > 0 ? { [genre]: "included" } : {},
    demographic: {},
    themes: {},
    more: {},
    origin: [],
    adult: getShowAdultStatus(),
  };
}

// Genres, tags and languages of the website: fetched from the API and cached for two days.

/** Id of the form row (and part of the saved key) of a tag category. */
export function categoryRowId(categoryName: string): string {
  return categoryName.toLowerCase().replace(/[^a-z0-9]/g, "_");
}

export function getFilters(): GenreFilters {
  const empty: GenreFilters = {
    demographic: [],
    genre: [],
    more: [],
    themeAndContent: [],
    language: [],
  };
  const stored = Application.getState("search_filter") as string | undefined;
  if (stored === undefined) return empty;
  try {
    return JSON.parse(stored) as GenreFilters;
  } catch {
    return empty; // a corrupted cache counts as empty: it is fetched again
  }
}

export function getTagCategories(): Record<string, TagItem[]> {
  const names = Application.getState("search_categories") as string | undefined;
  if (names === undefined) return {};

  const categories: Record<string, TagItem[]> = {};
  for (const name of JSON.parse(names) as string[]) {
    const tags = Application.getState(`filter_cat_${categoryRowId(name)}`) as string | undefined;
    if (tags) categories[name] = JSON.parse(tags) as TagItem[];
  }
  return categories;
}

/** Fetches the genres, tags and languages when the cache is missing, old or `force` is true. */
export async function updateFilters(force: boolean): Promise<void> {
  const fetchedAt = Number(Application.getState("last_genres_fetch") ?? 0);
  const isFresh = fetchedAt + FILTERS_CACHE_SECONDS > new Date().valueOf() / 1000;
  const filters = getFilters();
  const hasFilters =
    filters.genre.length +
      filters.themeAndContent.length +
      filters.demographic.length +
      filters.more.length >
    0;
  const hasCategories = Application.getState("search_categories") !== undefined;
  if (!force && isFresh && hasFilters && hasCategories) return;

  const [genres, languages, catalog] = await Promise.all([
    makeRequest({ url: apiUrl(["api", "manga", "genres"]), method: "GET" }),
    makeRequest({ url: apiUrl(["api", "languages"]), method: "GET" }),
    makeRequest({ url: apiUrl(["api", "filters", "catalog"]), method: "GET" }),
  ]);

  Application.setState(
    JSON.stringify({ ...parseGenres(genres), language: parseLanguages(languages) }),
    "search_filter",
  );
  const categories = parseTagCatalog(catalog);
  for (const [name, tags] of Object.entries(categories)) {
    Application.setState(JSON.stringify(tags), `filter_cat_${categoryRowId(name)}`);
  }
  Application.setState(JSON.stringify(Object.keys(categories)), "search_categories");
  Application.setState(String(new Date().valueOf() / 1000), "last_genres_fetch");
}

export class SettingsForm extends Form {
  userAgent: string;
  constructor(userAgent: string) {
    super();
    this.userAgent = userAgent;
  }

  override getSections() {
    const loggedIn = isLoggedIn();
    return [
      Section(
        {
          id: "account",
          header: "Account Settings",
        },
        [
          WebViewRow("loginRow", {
            title: "Login",
            request: {
              url: `${DOMAIN}/login`,
              method: "GET",
              headers: { "user-agent": this.userAgent },
            },
            isHidden: loggedIn,
            onComplete: Application.Selector(this as SettingsForm, "handleLogin"),
            onCancel: Application.Selector(this as SettingsForm, "handleLoginCancel"),
          }),
          LabelRow("logged", {
            title: "Logged in as",
            subtitle: `Account ID: ${getUsername() ?? ""}`,
            isHidden: !loggedIn,
          }),
          ButtonRow("logout", {
            title: "Logout",
            isHidden: !loggedIn,
            onSelect: Application.Selector(this as SettingsForm, "handleLogoutButton"),
          }),
        ],
      ),
      Section(
        {
          id: "section_settings",
          header: "Sections Settings",
          footer: "This settings apply on sections only",
        },
        [
          SelectRow("section_type", {
            title: "Content Type",
            value: getSectionContentTypes(),
            options: ORIGIN,
            minItemCount: 1,
            maxItemCount: ORIGIN.length,
            onValueChange: Application.Selector(
              this as SettingsForm,
              "handleSectionTypeStatusChange",
            ),
          }),
          ToggleRow("range_type", {
            title: "Use Time range in sections",
            subtitle:
              "Day/Week/Month ranges may return fewer items and do not contain some information",
            value: getRangeStatus(),
            onValueChange: Application.Selector(
              this as SettingsForm,
              "handleRangeTypeStatusChange",
            ),
          }),
          ToggleRow("multipage_section", {
            title: "Use Multipage on Latest Update",
            subtitle: "Using multipage might have different results from the website homepage",
            value: getMultipageStatus(),
            onValueChange: Application.Selector(
              this as SettingsForm,
              "handleMultipageStatusChange",
            ),
          }),
          NavigationRow("sectionOrder", {
            title: "Sections Order",
            subtitle: "Sections Order",
            form: new SectionOrderForm(),
          }),
        ],
      ),
      Section(
        {
          id: "global_settings",
          header: "Global Settings",
        },
        [
          NavigationRow("searchFilters", {
            title: "Content Settings",
            isDisabled: !loggedIn,
            subtitle: loggedIn ? "" : "You need to be logged in to use this settings",
            form: new ProfileSettingsForm(),
          }),
          MenuRow("toggle_adult", {
            title: "Show Adult results",
            value: getShowAdultStatus(),
            items: ADULT_FILTER,
            onSelect: Application.Selector(this as SettingsForm, "handleShowAdultStatusChange"),
          }),
        ],
      ),
      Section(
        {
          id: "chapter_settings",
          footer: "Chapters Settings",
        },
        [
          SelectRow("language", {
            title: "Language",
            value: getChaptersLanguage(),
            options: getFilters().language,
            minItemCount: 0,
            maxItemCount: 1,
            onValueChange: Application.Selector(
              this as SettingsForm,
              "handleLanguageChaptersChange",
            ),
          }),
        ],
      ),
      Section(
        {
          id: "reset_settings",
          footer: "Filters",
        },
        [
          ButtonRow("reload_genres", {
            title: "Refresh genres filters",
            onSelect: Application.Selector(this as SettingsForm, "resetFiltersDialog"),
          }),
        ],
      ),
    ];
  }

  async handleLogin(cookies: Cookie[]): Promise<void> {
    await logIn(cookies); // also invalidates the discover sections
    this.reloadForm();
  }

  async handleLoginCancel(): Promise<void> {
    this.reloadForm();
  }

  async handleLogoutButton(): Promise<void> {
    throw new FormConfirmationError(
      Application.Selector(this as SettingsForm, "handleLogoutConfirm"),
      "Do you want to logout?",
    );
  }

  async handleLogoutConfirm(): Promise<void> {
    logOut();
    this.reloadForm();
  }

  async handleShowAdultStatusChange(value: string): Promise<void> {
    setShowAdultStatus(value);
    this.reloadForm();
  }

  async handleLanguageChaptersChange(value: string[]): Promise<void> {
    setChaptersLanguage(value);
    this.reloadForm();
  }

  async handleRangeTypeStatusChange(value: boolean): Promise<void> {
    Application.invalidateDiscoverSections();
    setRangeStatus(value);
    this.reloadForm();
  }

  async handleMultipageStatusChange(value: boolean): Promise<void> {
    Application.invalidateDiscoverSections();
    setMultipageStatus(value);
    this.reloadForm();
  }

  async handleSectionTypeStatusChange(value: string[]): Promise<void> {
    const hadAnyBefore = getSectionContentTypes().includes("");
    const hasAnyNow = value.includes("");

    if (hadAnyBefore && value.length > 1) {
      value = value.filter((v) => v !== "");
    } else if (!hadAnyBefore && hasAnyNow) {
      value = [""];
    }

    setSectionContentTypes(value);
    this.reloadForm();
  }

  async resetFiltersDialog(): Promise<void> {
    throw new FormConfirmationError(
      Application.Selector(this as SettingsForm, "resetFilters"),
      "Do you want to refresh genres filters?",
    );
  }

  async resetFilters(): Promise<void> {
    await updateFilters(true);
  }
}

class SectionOrderForm extends Form {
  override getSections() {
    const onReorderSelectorId = Application.Selector(this as SectionOrderForm, "rowDidReorder");
    const onDeletionSelectorId = Application.Selector(this as SectionOrderForm, "rowDidDelete");

    return [
      {
        ...EditSection("edit", {
          id: "edit",
          header: "Section order",
          footer: "Long press to reorder, swipe to hide",
          items: getDiscoverySectionsOrder().map((item) => this.itemRow(item)),
        }),
        allowDeletion: true,
        allowReorder: true,
        onReorder: onReorderSelectorId,
        onDeletion: onDeletionSelectorId,
      } as unknown as FormSectionElement<unknown>,
      ...(getDeletedDiscoverySections().length > 0
        ? [new AddSectionSelect().getDeletedSections()]
        : []),
      Section("status", [
        ButtonRow("reset", {
          title: "Reset all Sections",
          isHidden: getDeletedDiscoverySections().length == 0,
          onSelect: Application.Selector(this as SectionOrderForm, "resetFiltersDialog"),
        }),
      ]),
    ];
  }

  async resetFiltersDialog(): Promise<void> {
    throw new FormConfirmationError(
      Application.Selector(this as SectionOrderForm, "handleLimitStatusChangeReset"),
      "Do you want to restore all deleted sections?",
    );
  }

  async handleLimitStatusChangeReset(): Promise<void> {
    setDiscoverySectionsOrder(discoverySections);
    setDeletedDiscoverySections([]);
    Application.invalidateDiscoverSections();
    this.reloadForm();
  }

  private itemRow(item: SectionOrderItem): FormItemElement<unknown> {
    return LabelRow(item.id, {
      title: item.title,
    });
  }

  async rowDidDelete(index: number): Promise<void> {
    const deleted = getDeletedDiscoverySections();
    const sections = getDiscoverySectionsOrder();
    deleted.push(...sections.splice(index, 1));
    setDeletedDiscoverySections(deleted);
    setDiscoverySectionsOrder(sections);
    Application.invalidateDiscoverSections();
    this.reloadForm();
  }

  async rowDidReorder(sourceIndex: number, destinationIndex: number): Promise<void> {
    const sections = getDiscoverySectionsOrder();
    const [item] = sections.splice(sourceIndex, 1);
    if (item) {
      sections.splice(destinationIndex, 0, item);
    }
    setDiscoverySectionsOrder(sections);
    Application.invalidateDiscoverSections();
    this.reloadForm();
  }
}

class AddSectionSelect {
  onSelectLabelProxy = new Proxy(this, {
    has(target, p) {
      if (typeof p == "string" && p.startsWith("onSelect_")) {
        return true;
      } else {
        return Object.hasOwn(target, p);
      }
    },
    get(target, p) {
      if (typeof p == "string" && p.startsWith("onSelect_")) {
        const rowId = p.slice(9);
        return async () => {
          await target["onSelect"](rowId);
        };
      } else {
        // @ts-ignore
        return target[p];
      }
    },
  });

  deletedForms = getDeletedDiscoverySections();
  getDeletedSections(): FormSectionElement<unknown> {
    return Section(
      { id: "addSectionSelect", footer: "Tap to restore" },
      this.deletedForms.flatMap((item) =>
        LabelRow(item.id, {
          title: item.title,
          // @ts-expect-error
          onSelect: Application.Selector(this.onSelectLabelProxy, "onSelect_" + item.id),
        }),
      ),
    );
  }

  async onSelect(rowId: string): Promise<void> {
    const sections = getDiscoverySectionsOrder();
    const selectedDeletedItems = this.deletedForms.filter((item) => item.id === rowId);
    sections.push(selectedDeletedItems[0]!);
    setDiscoverySectionsOrder(sections);
    setDeletedDiscoverySections(this.deletedForms.filter((item) => item.id !== rowId));
    Application.invalidateDiscoverSections();
    this.deletedForms = getDeletedDiscoverySections();
  }
}

class ProfileSettingsForm extends Form {
  hiddenTags?: string[];
  getSettingRequest?: Promise<unknown>;

  override formDidAppear(): void {
    this.getSettingRequest = makeRequest({ url: apiUrl(["api", "filters", "me"]), method: "GET" })
      .then((body) => {
        this.hiddenTags = parseProfileSettings(body);
      })
      .finally(() => {
        this.reloadForm();
      });
  }

  getTagsFilter(): FormItemElement<unknown>[] {
    return Object.entries(getTagCategories()).map(([categoryName, tags]) => {
      const rowId = categoryRowId(categoryName);
      const itemsArray = tags.map((tag: TagItem) => ({
        id: normalizeId(tag.name),
        title: tag.name,
      }));
      const categoryItemIds = new Set(itemsArray.map((item) => normalizeId(item.id)));
      const rowInitialValue = this.hiddenTags
        ? this.hiddenTags.filter((id) => categoryItemIds.has(normalizeId(id)))
        : [];
      return SelectRow(rowId, {
        title: categoryName,
        layout: "list",
        onValueChange: Application.Selector(this as ProfileSettingsForm, "handleTagsChange"),
        items: itemsArray,
        value: rowInitialValue.map((tag) => normalizeId(tag)),
        minItemCount: 0,
        maxItemCount: tags.length,
        isHidden: false,
      });
    });
  }

  override getSections() {
    if (this.hiddenTags == undefined) {
      return [Section("loading", [LabelRow("loading", { title: "Loading..." })])];
    }
    return [
      Section(
        {
          id: "tags",
          header: "Tags",
          footer: "Choose Tags to be hidden on home, browse and search",
        },
        this.getTagsFilter(),
      ),
    ];
  }

  async handleTagsChange(value: string[]): Promise<void> {
    await makeRequest({
      url: apiUrl(["api", "filters", "me"]),
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Origin: DOMAIN,
        Referer: DOMAIN,
      },
      body: JSON.stringify({ hidden_terms: value.map((tag) => deNormalizeId(tag)) }),
    });
    this.reloadForm();
    Application.invalidateDiscoverSections();
  }
}
