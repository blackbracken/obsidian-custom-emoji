import { Plugin, MarkdownPostProcessorContext, TFile } from 'obsidian';

export default class CustomEmojiPlugin extends Plugin {
    private emojiMap: Map<string, string> = new Map();
    private emojiPattern: RegExp;

    async onload() {
        console.log('Loading Custom Emoji Plugin');

        await this.loadEmojis();
        console.log('Loaded emojis:', Array.from(this.emojiMap.keys()));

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
        console.log('Unloading Custom Emoji Plugin');
    }

    private isCustomEmojiFile(path: string): boolean {
        return path.startsWith('.obsidian/custom-emoji/') &&
               (path.endsWith('.jpg') || path.endsWith('.png') || path.endsWith('.webp'));
    }

    private async loadEmojis() {
        this.emojiMap.clear();

        const customEmojiPath = '.obsidian/custom-emoji';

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
                        console.log(`Loading emoji: ${emojiName} -> ${resourcePath}`);
                        this.emojiMap.set(emojiName, resourcePath);
                    } catch (error) {
                        console.error(`Failed to get resource path for ${file}:`, error);
                    }
                }
            }

            this.updateEmojiPattern();

        } catch (error) {
            console.log('Custom emoji directory not found, creating it...');
            try {
                await adapter.mkdir(customEmojiPath);
            } catch (mkdirError) {
                console.error('Failed to create custom emoji directory:', mkdirError);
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
        console.log('Post processor called, emoji count:', this.emojiMap.size);
        console.log('Element text content:', element.textContent);
        console.log('Emoji pattern:', this.emojiPattern?.source);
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
            console.log('Checking text node:', text);

            if (this.emojiPattern.test(text)) {
                console.log('Pattern matched in text:', text);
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
            console.log(`Found emoji pattern: ${match[0]}, name: ${emojiName}, url: ${emojiUrl}`);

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
                img.onerror = () => console.error(`Failed to load emoji image: ${emojiUrl}`);
                img.onload = () => console.log(`Successfully loaded emoji: ${emojiName}`);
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