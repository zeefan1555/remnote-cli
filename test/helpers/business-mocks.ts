/**
 * Mock implementations for testing
 */
import { vi } from 'vitest';
import type {
  RichTextInterface,
  PluginCardType,
  PluginRem,
  RepetitionStatusInterface,
  SetRemType,
} from '@remnote/plugin-sdk';
import { RemType } from '../../src/business/sdk-constants.generated.js';

/**
 * Mock Rem implementation
 */
export class MockCard {
  constructor(
    readonly _id: string,
    readonly remId: string,
    readonly type: PluginCardType,
    readonly createdAt: number,
    readonly repetitionHistory?: RepetitionStatusInterface[],
    readonly nextRepetitionTime?: number,
    readonly timesWrongInRow?: number,
    readonly lastRepetitionTime?: number
  ) {}
}

export class MockRem {
  _id: string;
  text: RichTextInterface;
  backText?: RichTextInterface;
  type: RemType = RemType.DEFAULT_TYPE;
  private children: MockRem[] = [];
  private tags: string[] = [];
  private parentRem: MockRem | null = null;
  get parent(): string | undefined {
    return this.parentRem?._id;
  }
  private _isDocument = false;
  private _isFolder = false;
  private _powerups: string[] = [];
  private _practiceDirection: 'forward' | 'backward' | 'both' | 'none' = 'none';
  private _aliases: MockRem[] = [];
  private aliasOwner: MockRem | null = null;
  private _taggedRems: MockRem[] = [];
  private _tagRems: MockRem[] = [];
  private _sources: MockRem[] = [];
  private _isPowerupProperty = false;
  private _isPowerupPropertyListItem = false;
  private _isPowerupSlot = false;
  private _isPowerupEnum = false;
  private _isProperty = false;
  private _propertyType: string | undefined;
  private _tagPropertyValues = new Map<string, RichTextInterface>();
  private _isTable = false;
  private cards: MockCard[] = [];
  private _isTodo = false;
  private _todoStatus: 'Finished' | 'Unfinished' | undefined;
  private _collapsedByPortal = new Map<string, boolean>();
  private _referencedRems: MockRem[] = [];
  private _referencingRems: MockRem[] = [];
  private _isCardItem = false;
  private _fontSize: 'H1' | 'H2' | 'H3' | undefined;
  private taskLookup?: (id: string) => MockRem | undefined;
  private taskAll?: () => MockRem[];

  constructor(id: string, text: string) {
    this._id = id;
    this.text = [text];
  }

  /** Opt-in native graph semantics for task regressions; legacy fixtures remain unchanged. */
  enableTaskSemantics(lookup: (id: string) => MockRem | undefined, all: () => MockRem[]): void {
    this.taskLookup = lookup;
    this.taskAll = all;
  }
  setIsCardItemMock(value: boolean): void {
    this._isCardItem = value;
  }
  async isCardItem(): Promise<boolean> {
    return this._isCardItem;
  }
  async setIsCardItem(isCardItem: boolean): Promise<void> {
    this._isCardItem = isCardItem;
  }
  async addPowerup(code: string): Promise<void> {
    if (!this._powerups.includes(code)) this._powerups.push(code);
  }
  async removePowerup(code: string): Promise<void> {
    this._powerups = this._powerups.filter((value) => value !== code);
  }

  /** Configure mock to behave as a document */
  setIsDocumentMock(val: boolean): void {
    this._isDocument = val;
  }

  /** Configure mock to behave as a folder */
  setIsFolderMock(val: boolean): void {
    this._isFolder = val;
  }

  /** Add a powerup code (e.g. BuiltInPowerupCodes.DailyDocument) */
  addPowerupMock(code: string): void {
    this._powerups.push(code);
  }

  /** Set the mock practice direction */
  setPracticeDirectionMock(dir: 'forward' | 'backward' | 'both' | 'none'): void {
    this._practiceDirection = dir;
  }

  /** Set mock aliases (pass RichTextInterface arrays which become MockRem .text) */
  setAliasesMock(aliases: RichTextInterface[]): void {
    this._aliases = aliases.map((rt, idx) => {
      const aliasRem = new MockRem(`${this._id}_alias_${idx}`, '');
      aliasRem.text = rt;
      aliasRem.aliasOwner = this;
      return aliasRem;
    });
  }

  async getAliases(): Promise<MockRem[]> {
    return this._aliases;
  }

  async getOrCreateAliasWithText(aliasText: RichTextInterface): Promise<MockRem> {
    const existing = this._aliases.find((aliasRem) =>
      Object.is(JSON.stringify(aliasRem.text), JSON.stringify(aliasText))
    );
    if (existing) return existing;

    const aliasRem = new MockRem(`${this._id}_alias_${this._aliases.length}`, '');
    aliasRem.text = aliasText;
    aliasRem.aliasOwner = this;
    this._aliases.push(aliasRem);
    return aliasRem;
  }

  setTaggedRemsMock(taggedRems: MockRem[]): void {
    this._taggedRems = taggedRems;
  }

  async taggedRem(): Promise<MockRem[]> {
    return this.taskAll
      ? this.taskAll().filter((rem) => rem.getTags().includes(this._id))
      : this._taggedRems;
  }

  setTagRemsMock(tagRems: MockRem[]): void {
    this._tagRems = tagRems;
  }

  async getTagRems(): Promise<MockRem[]> {
    return this._tagRems;
  }

  setPowerupPropertyMock(val: boolean): void {
    this._isPowerupProperty = val;
  }

  setPowerupPropertyListItemMock(val: boolean): void {
    this._isPowerupPropertyListItem = val;
  }

  setPowerupSlotMock(val: boolean): void {
    this._isPowerupSlot = val;
  }

  setPowerupEnumMock(val: boolean): void {
    this._isPowerupEnum = val;
  }

  async isDocument(): Promise<boolean> {
    return this._isDocument;
  }

  async setIsDocument(isDocument: boolean): Promise<void> {
    this._isDocument = isDocument;
  }

  async isFolder(): Promise<boolean> {
    return this._isFolder;
  }

  async setIsFolder(isFolder: boolean): Promise<void> {
    this._isFolder = isFolder;
  }

  async hasPowerup(code: string): Promise<boolean> {
    return this._powerups.includes(code);
  }

  async getPracticeDirection(): Promise<'forward' | 'backward' | 'both' | 'none'> {
    return this._practiceDirection;
  }

  async isPowerupProperty(): Promise<boolean> {
    return this._isPowerupProperty;
  }

  async isPowerupPropertyListItem(): Promise<boolean> {
    return this._isPowerupPropertyListItem;
  }

  async isPowerupSlot(): Promise<boolean> {
    return this._isPowerupSlot;
  }

  async isPowerupEnum(): Promise<boolean> {
    return this._isPowerupEnum;
  }

  /** Configure mock to behave as a property */
  setIsPropertyMock(val: boolean): void {
    this._isProperty = val;
  }

  async isProperty(): Promise<boolean> {
    return this._isProperty;
  }

  /** Set the mock property type */
  setPropertyTypeMock(type: string): void {
    this._propertyType = type;
  }

  async getPropertyType(): Promise<string | undefined> {
    return this._propertyType;
  }

  /** Set a property value for a specific property on this tagged rem */
  setTagPropertyValueMock(propertyId: string, value: RichTextInterface): void {
    this._tagPropertyValues.set(propertyId, value);
  }

  async getTagPropertyValue(propertyId: string): Promise<RichTextInterface> {
    return this._tagPropertyValues.get(propertyId) ?? [];
  }

  async setTagPropertyValue(
    propertyId: string,
    value: RichTextInterface | undefined
  ): Promise<void> {
    if (value === undefined) {
      this._tagPropertyValues.delete(propertyId);
      return;
    }

    this._tagPropertyValues.set(propertyId, value);
  }

  /** Configure mock to behave as a table */
  setIsTableMock(val: boolean): void {
    this._isTable = val;
  }

  async isTable(): Promise<boolean> {
    return this._isTable;
  }

  setCardsMock(cards: MockCard[]): void {
    this.cards = cards;
  }

  async getCards(): Promise<MockCard[]> {
    return this.cards;
  }

  async setText(text: RichTextInterface): Promise<void> {
    this.text = text;
  }

  async getFontSize(): Promise<'H1' | 'H2' | 'H3' | undefined> {
    return this._fontSize;
  }

  async setFontSize(fontSize: 'H1' | 'H2' | 'H3' | undefined): Promise<void> {
    this._fontSize = fontSize;
  }

  async setBackText(text: RichTextInterface): Promise<void> {
    this.backText = text;
  }

  async setType(type: SetRemType | RemType): Promise<void> {
    this.type = type as RemType;
  }

  async setParent(
    parent: PluginRem | MockRem | null,
    positionAmongstSiblings?: number
  ): Promise<void> {
    if (this.parentRem) {
      this.parentRem.children = this.parentRem.children.filter((child) => child !== this);
    }

    this.parentRem = parent as MockRem | null;

    if (this.parentRem) {
      const existingIndex = this.parentRem.children.indexOf(this);
      if (existingIndex !== -1) {
        this.parentRem.children.splice(existingIndex, 1);
      }
      const insertIndex = positionAmongstSiblings ?? this.parentRem.children.length;
      this.parentRem.children.splice(insertIndex, 0, this);
    }
  }

  async getChildrenRem(): Promise<MockRem[]> {
    return this.children;
  }

  async getDescendants(): Promise<MockRem[]> {
    const descendants: MockRem[] = [];
    for (const child of this.children) {
      descendants.push(child, ...(await child.getDescendants()));
    }
    return descendants;
  }

  async allRemInDocumentOrPortal(): Promise<MockRem[]> {
    return await this.getDescendants();
  }

  async getParentRem(): Promise<MockRem | undefined> {
    return this.parentRem ?? undefined;
  }

  async addTag(tagId: string): Promise<void> {
    if (!this.tags.includes(tagId)) {
      this.tags.push(tagId);
    }
    if (!this._tagRems.some((tag) => tag._id === tagId)) {
      this._tagRems.push(this.taskLookup?.(tagId) ?? new MockRem(tagId, tagId));
    }
  }

  async removeTag(tagId: string): Promise<void> {
    this.tags = this.tags.filter((id) => id !== tagId);
    this._tagRems = this._tagRems.filter((tag) => tag._id !== tagId);
  }

  async addSource(source: PluginRem | string): Promise<void> {
    const rem = typeof source === 'string' ? this.taskLookup?.(source) : (source as MockRem);
    if (rem && !this._sources.some((item) => item._id === rem._id)) this._sources.push(rem);
  }

  async getSources(): Promise<MockRem[]> {
    return this._sources;
  }

  setTodoMock(isTodo: boolean, status?: 'Finished' | 'Unfinished'): void {
    this._isTodo = isTodo;
    this._todoStatus = isTodo ? (status ?? 'Unfinished') : undefined;
  }

  async isTodo(): Promise<boolean> {
    return this._isTodo;
  }

  async getTodoStatus(): Promise<'Finished' | 'Unfinished' | undefined> {
    return this._todoStatus;
  }

  async setTodoStatus(status: 'Finished' | 'Unfinished'): Promise<void> {
    this._todoStatus = status;
  }

  async isCollapsed(portalId: string): Promise<boolean> {
    return this._collapsedByPortal.get(portalId) ?? false;
  }

  async setIsCollapsed(isCollapsed: boolean, portalId: string): Promise<boolean> {
    this._collapsedByPortal.set(portalId, isCollapsed);
    return isCollapsed;
  }

  setReferencedRemsMock(rems: MockRem[]): void {
    this._referencedRems = rems;
  }

  setReferencingRemsMock(rems: MockRem[]): void {
    this._referencingRems = rems;
  }

  async remsBeingReferenced(): Promise<MockRem[]> {
    if (!this.taskLookup) return this._referencedRems;
    const ids = new Set<string>();
    const collect = (value: unknown): void => {
      if (Array.isArray(value)) {
        value.forEach(collect);
        return;
      }
      if (!value || typeof value !== 'object') return;
      const record = value as Record<string, unknown>;
      if (record.i === 'q' && typeof record._id === 'string') ids.add(record._id);
      Object.values(record).forEach(collect);
    };
    collect(this.text);
    collect(this.backText);
    return [...ids].flatMap((id) => {
      const rem = this.taskLookup!(id);
      return rem ? [rem] : [];
    });
  }

  async remsReferencingThis(): Promise<MockRem[]> {
    if (!this.taskAll) return this._referencingRems;
    const targetId = this._id;
    const containsTarget = (value: unknown): boolean => {
      if (Array.isArray(value)) return value.some(containsTarget);
      if (!value || typeof value !== 'object') return false;
      const record = value as Record<string, unknown>;
      if (record.i === 'q' && record._id === targetId) return true;
      return Object.values(record).some(containsTarget);
    };
    return this.taskAll().filter(
      (rem) => rem._id !== targetId && (containsTarget(rem.text) || containsTarget(rem.backText))
    );
  }

  async remove(): Promise<void> {
    if (this.aliasOwner) {
      this.aliasOwner._aliases = this.aliasOwner._aliases.filter((alias) => alias !== this);
      this.aliasOwner = null;
    }
    if (this.parentRem) {
      this.parentRem.children = this.parentRem.children.filter((child) => child !== this);
    }
    this.parentRem = null;
    this.children = [];
  }

  getTags(): string[] {
    return this.tags;
  }
}

/**
 * Mock RemNote Plugin SDK
 */
export class MockRemNotePlugin {
  rootURL = 'https://example.test/plugin/';
  private rems = new Map<string, MockRem>();
  private remsByName = new Map<string, MockRem>();
  private nextId = 1;
  private taskSemantics = false;
  enableTaskSemantics(): void {
    this.taskSemantics = true;
    for (const rem of this.rems.values())
      rem.enableTaskSemantics(
        (id) => this.rems.get(id),
        () => [...this.rems.values()]
      );
  }
  private makeRem(id: string, text: string): MockRem {
    const rem = new MockRem(id, text);
    if (this.taskSemantics)
      rem.enableTaskSemantics(
        (target) => this.rems.get(target),
        () => [...this.rems.values()]
      );
    return rem;
  }

  private eventListeners = new Map<
    string,
    Array<{ listenerKey: string | undefined; callback: (event: unknown) => void }>
  >();

  kb = { getCurrentKnowledgeBaseData: vi.fn(async () => ({ _id: 'test-kb', name: 'Test KB' })) };

  rem = {
    getAll: vi.fn(async (): Promise<MockRem[]> => [...this.rems.values()]),
    findMany: vi.fn(async (ids: string[]): Promise<MockRem[]> =>
      ids.flatMap((id) => {
        const rem = this.rems.get(id);
        return rem ? [rem] : [];
      })
    ),
    createRem: vi.fn(async (): Promise<MockRem> => {
      const id = `rem_${this.nextId++}`;
      const rem = this.makeRem(id, '');
      this.rems.set(id, rem);
      return rem;
    }),

    createLinkRem: vi.fn(async (url: string, addTitle = false): Promise<MockRem> => {
      const existing = [...this.rems.values()].find((rem) =>
        rem.text.some(
          (part) => typeof part === 'object' && part !== null && 'iUrl' in part && part.iUrl === url
        )
      );
      if (existing) return existing;
      const id = `link_${this.nextId++}`;
      const rem = this.makeRem(id, '');
      rem.text = [{ i: 'm', iUrl: url, text: addTitle ? url : url } as RichTextInterface[number]];
      this.rems.set(id, rem);
      return rem;
    }),

    findOne: vi.fn(async (id: string): Promise<MockRem | null> => {
      return this.rems.get(id) || null;
    }),

    findByName: vi.fn(async (names: string[], _parent: unknown): Promise<MockRem | null> => {
      const name = names[0];
      return this.remsByName.get(name) || null;
    }),

    createSingleRemWithMarkdown: vi.fn(
      async (markdown: string, parentId?: string): Promise<MockRem> => {
        const id = `rem_single_${this.nextId++}`;
        const richText = await this.richText.parseFromMarkdown(markdown);
        const rem = this.makeRem(id, '');
        rem.text = richText;
        this.rems.set(id, rem);
        if (parentId) {
          const parentRem = this.rems.get(parentId);
          if (parentRem) await rem.setParent(parentRem as never);
        }
        return rem;
      }
    ),

    createTreeWithMarkdown: vi.fn(
      async (markdown: string, parentId?: string): Promise<MockRem[]> => {
        const allCreated: MockRem[] = [];

        // Retain empty bullets: the SDK creates empty Rems for them.
        const lines = markdown
          .split('\n')
          .map((line) => {
            const stripped = line.replace(/^(\s*)[-*]?\s*/, '');
            const indent = line.match(/^(\s*)/)?.[1].length ?? 0;
            return { indent, text: stripped.trim(), emptyBullet: /^\s*[-*]\s*$/.test(line) };
          })
          .filter((l) => l.text.length > 0 || l.emptyBullet);

        if (lines.length === 0) return [];

        // Normalize indents to levels (0, 1, 2, ...)
        const indentValues = [...new Set(lines.map((l) => l.indent))].sort((a, b) => a - b);
        const levelOf = (indent: number) => indentValues.indexOf(indent);

        // Stack tracks [rem, level] from root to current path
        const parentRem = parentId ? (this.rems.get(parentId) ?? null) : null;
        const stack: Array<{ rem: MockRem; level: number }> = [];

        for (const line of lines) {
          const level = levelOf(line.indent);
          const id = `rem_md_${this.nextId++}`;
          const rem = this.makeRem(id, line.text);
          if (this.taskSemantics && /\s>>>\s*$/.test(line.text)) {
            rem.text = [line.text.replace(/\s>>>\s*$/, '')];
            rem.setPracticeDirectionMock('forward');
            rem.setCardsMock([new MockCard('card_' + id, id, 'forward', 1, [])]);
          }
          if (this.taskSemantics && /\s===\s*$/.test(line.text)) {
            rem.text = [line.text.replace(/\s===\s*$/, '')];
            rem.setIsCardItemMock(true);
            rem.setPracticeDirectionMock('forward');
            rem.setCardsMock([new MockCard(`card_${id}`, id, 'forward', 1, [])]);
          }
          this.rems.set(id, rem);
          allCreated.push(rem);

          // Pop stack until we find the parent level
          while (stack.length > 0 && stack[stack.length - 1].level >= level) {
            stack.pop();
          }

          if (stack.length === 0) {
            // Top-level: attach to supplied parentRem
            if (parentRem) {
              await rem.setParent(parentRem as never, (await parentRem.getChildrenRem()).length);
            }
          } else {
            const stackParent = stack[stack.length - 1].rem;
            await rem.setParent(stackParent as never, (await stackParent.getChildrenRem()).length);
            if (this.taskSemantics && line.text && (await stackParent.getCards()).length > 0)
              rem.setIsCardItemMock(true);
          }

          stack.push({ rem, level });
        }

        return allCreated;
      }
    ),
  };

  richText = {
    toString: vi.fn(async (text: RichTextInterface): Promise<string> =>
      text
        .map((part) =>
          typeof part === 'string'
            ? part
            : part && typeof part === 'object' && 'text' in part && typeof part.text === 'string'
              ? part.text
              : ''
        )
        .join('')
    ),
    rem: vi.fn((rem: string | MockRem) => ({
      value: vi.fn(async (): Promise<RichTextInterface> => [
        { i: 'q', _id: typeof rem === 'string' ? rem : rem._id } as RichTextInterface[number],
      ]),
    })),

    parseFromMarkdown: vi.fn(async (markdown: string): Promise<RichTextInterface> => {
      // Basic mock parsing for links: [text](url)
      const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/;
      const match = markdown.match(linkRegex);
      if (match) {
        return [
          {
            i: 'm',
            text: match[1],
            url: match[2],
          },
        ];
      }
      return [markdown];
    }),

    replaceAllRichText: vi.fn(
      async (
        richText: RichTextInterface,
        findText: RichTextInterface,
        replacementText: RichTextInterface
      ): Promise<RichTextInterface> => {
        const placeholder = findText[0];
        if (typeof placeholder !== 'string' || placeholder.length === 0) {
          return richText;
        }

        const replaceInText = (
          text: string,
          buildTextElement: (part: string) => RichTextInterface[number]
        ): RichTextInterface => {
          const parts = text.split(placeholder);
          if (parts.length === 1) {
            return [buildTextElement(text)];
          }

          const result: RichTextInterface = [];
          for (const [index, part] of parts.entries()) {
            if (part) {
              result.push(buildTextElement(part));
            }
            if (index < parts.length - 1) {
              result.push(...replacementText);
            }
          }
          return result;
        };

        return richText.flatMap((element) => {
          if (typeof element === 'string') {
            return replaceInText(element, (part) => part);
          }

          if (
            element &&
            typeof element === 'object' &&
            'i' in element &&
            element.i === 'm' &&
            typeof element.text === 'string'
          ) {
            return replaceInText(element.text, (part) => ({ ...element, text: part }));
          }

          return [element];
        }) as RichTextInterface;
      }
    ),
  };

  search = {
    search: vi.fn(
      async (
        _query: RichTextInterface,
        _filter?: unknown,
        options?: { numResults?: number }
      ): Promise<MockRem[]> => {
        const limit = options?.numResults ?? 20;
        return Array.from(this.rems.values()).slice(0, limit);
      }
    ),
  };

  date = {
    getDailyDoc: vi.fn(async (_date: Date): Promise<MockRem> => {
      const id = 'daily_doc';
      let dailyDoc = this.rems.get(id);
      if (!dailyDoc) {
        dailyDoc = new MockRem(id, 'Daily Document');
        this.rems.set(id, dailyDoc);
      }
      return dailyDoc;
    }),

    getTodaysDoc: vi.fn(async (): Promise<MockRem> => {
      return await this.date.getDailyDoc(new Date());
    }),
  };

  settings = {
    getSetting: vi.fn(async (id: string): Promise<unknown> => {
      return this.getSettingValue(id);
    }),

    setSetting: vi.fn(async (_id: string, _value: unknown): Promise<void> => {
      // Mock implementation
    }),

    registerBooleanSetting: vi.fn(async (): Promise<void> => {
      // Mock implementation
    }),

    registerStringSetting: vi.fn(async (): Promise<void> => {
      // Mock implementation
    }),
  };

  event = {
    addListener: vi.fn(
      (eventId: string, listenerKey: string | undefined, callback: (event: unknown) => void) => {
        const listeners = this.eventListeners.get(eventId) ?? [];
        listeners.push({ listenerKey, callback });
        this.eventListeners.set(eventId, listeners);
      }
    ),

    removeListener: vi.fn(
      (eventId: string, listenerKey: string | undefined, callback?: (event: unknown) => void) => {
        const listeners = this.eventListeners.get(eventId) ?? [];
        const filtered = listeners.filter((listener) => {
          if (listener.listenerKey !== listenerKey) {
            return true;
          }
          if (!callback) {
            return false;
          }
          return listener.callback !== callback;
        });
        this.eventListeners.set(eventId, filtered);
      }
    ),
  };

  messaging = {
    broadcast: vi.fn(async (message: unknown): Promise<void> => {
      this.emitEvent('MessageBroadcast', message);
    }),
  };

  storage = {
    setLocal: vi.fn(async (key: string, value: unknown): Promise<void> => {
      this.localStorageStore.set(key, structuredClone(value));
    }),
    getLocal: vi.fn(async <T = unknown>(key: string): Promise<T | undefined> => {
      const value = this.localStorageStore.get(key);
      return value === undefined ? undefined : (structuredClone(value) as T);
    }),
    setSession: vi.fn(async (key: string, value: unknown): Promise<void> => {
      this.sessionStorageStore.set(key, value);
      this.emitEvent('storage.session.changed', value, key);
    }),

    getSession: vi.fn(async <T = unknown>(key: string | undefined): Promise<T | undefined> => {
      if (!key) {
        return undefined;
      }
      return this.sessionStorageStore.get(key) as T | undefined;
    }),
  };

  app = {
    registerWidget: vi.fn(async (): Promise<void> => {
      // Mock implementation
    }),

    registerCommand: vi.fn(async (): Promise<void> => {
      // Mock implementation
    }),

    transaction: vi.fn(async <T>(fn: () => T | Promise<T>): Promise<Awaited<T>> => {
      return await fn();
    }),
  };

  // Helper methods
  private settingsStore = new Map<string, unknown>();
  private sessionStorageStore = new Map<string, unknown>();
  private localStorageStore = new Map<string, unknown>();

  private getSettingValue(id: string): unknown {
    return this.settingsStore.get(id);
  }

  setTestSetting(id: string, value: unknown): void {
    this.settingsStore.set(id, value);
  }

  addTestRem(id: string, text: string, name?: string): MockRem {
    const rem = this.makeRem(id, text);
    this.rems.set(id, rem);
    if (name) {
      this.remsByName.set(name, rem);
    }
    return rem;
  }

  clearTestData(): void {
    this.rems.clear();
    this.remsByName.clear();
    this.settingsStore.clear();
    this.sessionStorageStore.clear();
    this.localStorageStore.clear();
    this.eventListeners.clear();
    this.nextId = 1;
  }

  emitEvent(eventId: string, event: unknown, listenerKey?: string): void {
    const listeners = this.eventListeners.get(eventId) ?? [];
    listeners
      .filter((listener) => listenerKey === undefined || listener.listenerKey === listenerKey)
      .forEach((listener) => listener.callback(event));
  }

  getBroadcastMessages(): unknown[] {
    return this.messaging.broadcast.mock.calls.map(([message]) => message);
  }
}
