export interface PluginSettings {
    readonly emojiDirectory: string;
    readonly supportedFormats: readonly string[];
    readonly maxSuggestions: number;
    readonly debounceDelay: number;
    readonly emojiSize: string;
}

export const DEFAULT_SETTINGS: PluginSettings = {
    emojiDirectory: 'custom-emoji',
    supportedFormats: ['jpg', 'png', 'webp'] as const,
    maxSuggestions: 10,
    debounceDelay: 300,
    emojiSize: '1.2em'
};

export interface EmojiSuggestion {
    readonly name: string;
    readonly url: string;
    readonly displayText: string;
}

export interface EmojiLoadResult {
    readonly success: boolean;
    readonly emojis: ReadonlyMap<string, string>;
    readonly errors: readonly EmojiLoadError[];
}

export type EmojiLoadError = {
    readonly type: 'file-not-found' | 'invalid-format' | 'permission-denied' | 'unknown';
    readonly path: string;
    readonly message: string;
};

export type FileExtension = 'jpg' | 'png' | 'webp';