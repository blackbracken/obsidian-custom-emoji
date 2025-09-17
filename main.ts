import { Plugin, MarkdownPostProcessorContext, TFile, EditorSuggest, Editor, TAbstractFile, EditorPosition, EditorSuggestTriggerInfo, EditorSuggestContext } from 'obsidian';

interface EmojiSuggestion {
    name: string;
    url: string;
    displayText: string;
}

class EmojiSuggest extends EditorSuggest<EmojiSuggestion> {
    plugin: CustomEmojiPlugin;

    constructor(plugin: CustomEmojiPlugin) {
        super(plugin.app);
        this.plugin = plugin;
    }

    onTrigger(cursor: EditorPosition, editor: Editor, file: TFile | null): EditorSuggestTriggerInfo | null {
        const line = editor.getLine(cursor.line);
        const beforeCursor = line.substring(0, cursor.ch);
        const afterCursor = line.substring(cursor.ch);

        // 既に完成した絵文字パターンの後ろの : では補完を出さない
        const completeEmojiPattern = /:([a-zA-Z0-9_]+):$/;
        if (completeEmojiPattern.test(beforeCursor)) {
            return null;
        }

        // カーソルの後に : がある場合も補完を出さない（絵文字を編集中の可能性）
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

        for (const [name, url] of this.plugin.emojiMap.entries()) {
            if (name.toLowerCase().includes(query)) {
                suggestions.push({
                    name,
                    url,
                    displayText: `:${name}:`
                });
            }
        }

        return suggestions.slice(0, 10);
    }

    renderSuggestion(suggestion: EmojiSuggestion, el: HTMLElement): void {
        const container = el.createDiv({ cls: 'custom-emoji-suggestion' });

        const img = container.createEl('img', {
            cls: 'custom-emoji-preview',
            attr: {
                src: suggestion.url,
                alt: suggestion.displayText
            }
        });
        img.style.height = '20px';
        img.style.width = '20px';
        img.style.marginRight = '8px';
        img.style.verticalAlign = 'middle';

        container.createSpan({
            text: suggestion.displayText,
            cls: 'custom-emoji-text'
        });
    }

    selectSuggestion(suggestion: EmojiSuggestion, evt: MouseEvent | KeyboardEvent): void {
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
    private emojiPattern: RegExp;
    private emojiSuggest: EmojiSuggest;

    async onload() {
        await this.loadEmojis();

        this.emojiSuggest = new EmojiSuggest(this);
        this.registerEditorSuggest(this.emojiSuggest);

        this.registerMarkdownPostProcessor(this.emojiPostProcessor.bind(this));

        this.registerEvent(
            this.app.vault.on('create', (file) => {
                if (this.isCustomEmojiFile(file.path)) {
                    this.loadEmojis();
                }
            })
        );

        this.registerEvent(
            this.app.vault.on('delete', (file) => {
                if (this.isCustomEmojiFile(file.path)) {
                    this.loadEmojis();
                }
            })
        );

        this.registerEvent(
            this.app.vault.on('rename', (file, oldPath) => {
                if (this.isCustomEmojiFile(file.path) || this.isCustomEmojiFile(oldPath)) {
                    this.loadEmojis();
                }
            })
        );
    }

    async onunload() {
    }

    private isCustomEmojiFile(path: string): boolean {
        return path.startsWith('custom-emoji/') &&
               (path.endsWith('.jpg') || path.endsWith('.png') || path.endsWith('.webp'));
    }

    private async loadEmojis() {
        this.emojiMap.clear();

        const customEmojiPath = 'custom-emoji';

        const adapter = this.app.vault.adapter;

        try {
            const files = await adapter.list(customEmojiPath);

            for (const file of files.files) {
                const fileName = file.split('/').pop();
                if (!fileName) continue;

                const extension = fileName.split('.').pop()?.toLowerCase();
                if (extension && ['jpg', 'png', 'webp'].includes(extension)) {
                    const emojiName = fileName.substring(0, fileName.lastIndexOf('.'));

                    try {
                        const resourcePath = this.app.vault.adapter.getResourcePath(file);
                        this.emojiMap.set(emojiName, resourcePath);
                    } catch (error) {
                        // Skip files that can't be loaded
                    }
                }
            }

            this.updateEmojiPattern();

        } catch (error) {
            try {
                await adapter.mkdir(customEmojiPath);
            } catch (mkdirError) {
                // Directory creation failed
            }
        }
    }

    private updateEmojiPattern() {
        if (this.emojiMap.size === 0) {
            this.emojiPattern = /:never_match_this_pattern:/g;
            return;
        }

        const emojiNames = Array.from(this.emojiMap.keys())
            .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        const pattern = `:(?:${emojiNames.join('|')}):`;
        this.emojiPattern = new RegExp(pattern, 'g');
    }

    private emojiPostProcessor(element: HTMLElement, context: MarkdownPostProcessorContext) {
        if (this.emojiMap.size === 0) return;

        const walker = document.createTreeWalker(
            element,
            NodeFilter.SHOW_TEXT
        );

        const nodesToReplace: Array<{node: Text, replacements: Array<Node>}> = [];

        let node;
        while (node = walker.nextNode()) {
            const textNode = node as Text;
            const text = textNode.textContent || '';

            if (this.emojiPattern.test(text)) {
                const replacements = this.createEmojiNodes(text);
                if (replacements.length > 0) {
                    nodesToReplace.push({ node: textNode, replacements });
                }
            }
        }

        for (const { node, replacements } of nodesToReplace) {
            const parent = node.parentNode;
            if (parent) {
                for (const replacement of replacements) {
                    parent.insertBefore(replacement, node);
                }
                parent.removeChild(node);
            }
        }
    }

    private createEmojiNodes(text: string): Array<Node> {
        const nodes: Array<Node> = [];
        let lastIndex = 0;

        this.emojiPattern.lastIndex = 0;

        let match;
        while ((match = this.emojiPattern.exec(text)) !== null) {
            if (match.index > lastIndex) {
                nodes.push(document.createTextNode(text.substring(lastIndex, match.index)));
            }

            const emojiName = match[0].slice(1, -1);
            const emojiUrl = this.emojiMap.get(emojiName);

            if (emojiUrl) {
                const img = document.createElement('img');
                img.src = emojiUrl;
                img.alt = `:${emojiName}:`;
                img.classList.add('custom-emoji');
                img.style.height = '1.2em';
                img.style.width = 'auto';
                img.style.verticalAlign = 'middle';
                img.style.display = 'inline';
                img.style.margin = '0 0.1em';
                nodes.push(img);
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
}