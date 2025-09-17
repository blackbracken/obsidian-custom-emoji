import {
    Plugin,
    MarkdownPostProcessorContext,
    TFile,
    EditorSuggest,
    Editor,
    EditorPosition,
    EditorSuggestTriggerInfo,
    EditorSuggestContext,
    Notice
} from 'obsidian';

import {
    PluginSettings,
    DEFAULT_SETTINGS,
    EmojiSuggestion,
    EmojiLoadResult,
    EmojiLoadError
} from './types';

import {
    EMOJI_CLASS,
    EMOJI_STYLES,
    PREVIEW_STYLES,
    EMOJI_SUGGESTION_CLASS,
    EMOJI_PREVIEW_CLASS,
    EMOJI_TEXT_CLASS,
    NEVER_MATCH_PATTERN
} from './constants';

import {
    debounce,
    isValidImageExtension,
    extractFileName,
    extractFileExtension,
    removeFileExtension,
    escapeRegExp,
    createDocumentFragment
} from './utils';

class EmojiSuggest extends EditorSuggest<EmojiSuggestion> {
    constructor(private readonly plugin: CustomEmojiPlugin) {
        super(plugin.app);
    }

    onTrigger(cursor: EditorPosition, editor: Editor, _file: TFile | null): EditorSuggestTriggerInfo | null {
        const line = editor.getLine(cursor.line);
        const beforeCursor = line.substring(0, cursor.ch);
        const afterCursor = line.substring(cursor.ch);

        const completeEmojiPattern = /:([a-zA-Z0-9_]+):$/;
        if (completeEmojiPattern.test(beforeCursor)) {
            return null;
        }

        if (afterCursor.startsWith(':')) {
            return null;
        }

        const match = beforeCursor.match(/:([a-zA-Z0-9_]*)$/);
        if (match) {
            return {
                start: { line: cursor.line, ch: cursor.ch - match[0].length },
                end: cursor,
                query: match[1]
            };
        }

        return null;
    }

    getSuggestions(context: EditorSuggestContext): EmojiSuggestion[] {
        const query = context.query.toLowerCase();
        const suggestions: EmojiSuggestion[] = [];
        const settings = this.plugin.settings;

        for (const [name, url] of this.plugin.emojiMap.entries()) {
            if (name.toLowerCase().includes(query)) {
                suggestions.push({
                    name,
                    url,
                    displayText: `:${name}:`
                });
            }
        }

        return suggestions.slice(0, settings.maxSuggestions);
    }

    renderSuggestion(suggestion: EmojiSuggestion, el: HTMLElement): void {
        const container = el.createDiv({ cls: EMOJI_SUGGESTION_CLASS });

        const img = container.createEl('img', {
            cls: EMOJI_PREVIEW_CLASS,
            attr: {
                src: suggestion.url,
                alt: suggestion.displayText
            }
        });

        Object.assign(img.style, PREVIEW_STYLES);

        container.createSpan({
            text: suggestion.displayText,
            cls: EMOJI_TEXT_CLASS
        });
    }

    selectSuggestion(suggestion: EmojiSuggestion, _evt: MouseEvent | KeyboardEvent): void {
        const activeEditor = this.context?.editor;
        if (!activeEditor) return;

        const start = this.context?.start;
        const end = this.context?.end;
        if (!start || !end) return;

        activeEditor.replaceRange(suggestion.displayText, start, end);

        const newCursor = {
            line: start.line,
            ch: start.ch + suggestion.displayText.length
        };
        activeEditor.setCursor(newCursor);
    }
}

export default class CustomEmojiPlugin extends Plugin {
    public emojiMap: Map<string, string> = new Map();
    public settings: PluginSettings = DEFAULT_SETTINGS;

    private emojiPattern: RegExp = NEVER_MATCH_PATTERN;
    private emojiSuggest: EmojiSuggest | null = null;
    private debouncedLoadEmojis: (() => void) | null = null;

    async onload(): Promise<void> {
        await this.loadSettings();

        this.debouncedLoadEmojis = debounce(
            () => this.loadEmojis().catch(this.handleLoadError.bind(this)),
            this.settings.debounceDelay
        );

        const result = await this.loadEmojis();
        if (!result.success && result.errors.length > 0) {
            this.showErrors(result.errors);
        }

        this.emojiSuggest = new EmojiSuggest(this);
        this.registerEditorSuggest(this.emojiSuggest);
        this.registerMarkdownPostProcessor(this.emojiPostProcessor.bind(this));

        this.registerFileSystemEvents();
    }

    async onunload(): Promise<void> {
        this.emojiMap.clear();
        this.emojiSuggest = null;
        this.debouncedLoadEmojis = null;
    }

    private async loadSettings(): Promise<void> {
        const data = await this.loadData();
        this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
    }

    private registerFileSystemEvents(): void {
        this.registerEvent(
            this.app.vault.on('create', (file) => {
                if (this.isCustomEmojiFile(file.path)) {
                    this.debouncedLoadEmojis?.();
                }
            })
        );

        this.registerEvent(
            this.app.vault.on('delete', (file) => {
                if (this.isCustomEmojiFile(file.path)) {
                    this.debouncedLoadEmojis?.();
                }
            })
        );

        this.registerEvent(
            this.app.vault.on('rename', (file, oldPath) => {
                if (this.isCustomEmojiFile(file.path) || this.isCustomEmojiFile(oldPath)) {
                    this.debouncedLoadEmojis?.();
                }
            })
        );
    }

    private isCustomEmojiFile(path: string): boolean {
        const fileName = extractFileName(path);
        if (!fileName) return false;

        const extension = extractFileExtension(fileName);
        return path.startsWith(`${this.settings.emojiDirectory}/`) &&
               isValidImageExtension(extension);
    }

    private async loadEmojis(): Promise<EmojiLoadResult> {
        const errors: EmojiLoadError[] = [];
        const newEmojiMap = new Map<string, string>();

        try {
            const adapter = this.app.vault.adapter;
            const customEmojiPath = this.settings.emojiDirectory;

            try {
                const files = await adapter.list(customEmojiPath);

                for (const file of files.files) {
                    const result = this.processEmojiFile(file);
                    if (result.success) {
                        newEmojiMap.set(result.name!, result.url!);
                    } else if (result.error) {
                        errors.push(result.error);
                    }
                }
            } catch (listError) {
                try {
                    await adapter.mkdir(customEmojiPath);
                } catch (mkdirError) {
                    errors.push({
                        type: 'permission-denied',
                        path: customEmojiPath,
                        message: 'Failed to create emoji directory'
                    });
                }
            }

            this.emojiMap = newEmojiMap;
            this.updateEmojiPattern();

            return {
                success: errors.length === 0,
                emojis: newEmojiMap,
                errors
            };
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : 'Unknown error';
            errors.push({
                type: 'unknown',
                path: this.settings.emojiDirectory,
                message: errorMessage
            });

            return {
                success: false,
                emojis: newEmojiMap,
                errors
            };
        }
    }

    private processEmojiFile(file: string): {
        success: boolean;
        name?: string;
        url?: string;
        error?: EmojiLoadError
    } {
        const fileName = extractFileName(file);
        if (!fileName) {
            return {
                success: false,
                error: {
                    type: 'invalid-format',
                    path: file,
                    message: 'Invalid file path'
                }
            };
        }

        const extension = extractFileExtension(fileName);
        if (!isValidImageExtension(extension)) {
            return { success: false };
        }

        const emojiName = removeFileExtension(fileName);

        try {
            const resourcePath = this.app.vault.adapter.getResourcePath(file);
            return {
                success: true,
                name: emojiName,
                url: resourcePath
            };
        } catch (error) {
            return {
                success: false,
                error: {
                    type: 'file-not-found',
                    path: file,
                    message: 'Failed to get resource path'
                }
            };
        }
    }

    private updateEmojiPattern(): void {
        if (this.emojiMap.size === 0) {
            this.emojiPattern = NEVER_MATCH_PATTERN;
            return;
        }

        const emojiNames = Array.from(this.emojiMap.keys()).map(escapeRegExp);
        const pattern = `:(?:${emojiNames.join('|')}):`;
        this.emojiPattern = new RegExp(pattern, 'g');
    }

    private emojiPostProcessor(element: HTMLElement, _context: MarkdownPostProcessorContext): void {
        if (this.emojiMap.size === 0) return;

        const walker = document.createTreeWalker(
            element,
            NodeFilter.SHOW_TEXT
        );

        const nodesToReplace: Array<{ node: Text; replacements: Node[] }> = [];
        let node: Node | null;

        while (node = walker.nextNode()) {
            const textNode = node as Text;
            const text = textNode.textContent;

            if (!text || !this.emojiPattern.test(text)) continue;

            const replacements = this.createEmojiNodes(text);
            if (replacements.length > 0) {
                nodesToReplace.push({ node: textNode, replacements });
            }
        }

        this.replaceTextNodes(nodesToReplace);
    }

    private createEmojiNodes(text: string): Node[] {
        const nodes: Node[] = [];
        let lastIndex = 0;

        this.emojiPattern.lastIndex = 0;
        let match: RegExpExecArray | null;

        while ((match = this.emojiPattern.exec(text)) !== null) {
            if (match.index > lastIndex) {
                nodes.push(document.createTextNode(text.substring(lastIndex, match.index)));
            }

            const emojiName = match[0].slice(1, -1);
            const emojiUrl = this.emojiMap.get(emojiName);

            if (emojiUrl) {
                nodes.push(this.createEmojiImage(emojiName, emojiUrl));
            } else {
                nodes.push(document.createTextNode(match[0]));
            }

            lastIndex = match.index + match[0].length;
        }

        if (lastIndex < text.length) {
            nodes.push(document.createTextNode(text.substring(lastIndex)));
        }

        return nodes;
    }

    private createEmojiImage(emojiName: string, emojiUrl: string): HTMLImageElement {
        const img = document.createElement('img');
        img.src = emojiUrl;
        img.alt = `:${emojiName}:`;
        img.classList.add(EMOJI_CLASS);
        Object.assign(img.style, EMOJI_STYLES);
        return img;
    }

    private replaceTextNodes(nodesToReplace: Array<{ node: Text; replacements: Node[] }>): void {
        for (const { node, replacements } of nodesToReplace) {
            const parent = node.parentNode;
            if (!parent) continue;

            const fragment = createDocumentFragment();
            for (const replacement of replacements) {
                fragment.appendChild(replacement);
            }
            parent.replaceChild(fragment, node);
        }
    }

    private handleLoadError(error: unknown): void {
        const message = error instanceof Error ? error.message : 'Unknown error';
        new Notice(`Failed to load emojis: ${message}`);
    }

    private showErrors(errors: readonly EmojiLoadError[]): void {
        const errorMessage = errors
            .slice(0, 3)
            .map(e => `${e.path}: ${e.message}`)
            .join('\n');

        new Notice(`Emoji loading issues:\n${errorMessage}`);
    }
}