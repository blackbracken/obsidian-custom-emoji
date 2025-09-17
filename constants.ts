export const EMOJI_PATTERN_PREFIX = ':';
export const EMOJI_PATTERN_SUFFIX = ':';
export const EMOJI_CLASS = 'custom-emoji';
export const EMOJI_SUGGESTION_CLASS = 'custom-emoji-suggestion';
export const EMOJI_PREVIEW_CLASS = 'custom-emoji-preview';
export const EMOJI_TEXT_CLASS = 'custom-emoji-text';

export const EMOJI_STYLES = {
    height: '1.2em',
    width: 'auto',
    verticalAlign: 'middle',
    display: 'inline',
    margin: '0 0.1em'
} as const;

export const PREVIEW_STYLES = {
    height: '20px',
    width: '20px',
    marginRight: '8px',
    verticalAlign: 'middle'
} as const;

export const NEVER_MATCH_PATTERN = /:never_match_this_pattern:/g;