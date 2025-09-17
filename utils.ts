import { FileExtension } from './types';

export function debounce<T extends (...args: any[]) => any>(
    func: T,
    wait: number
): (...args: Parameters<T>) => void {
    let timeout: ReturnType<typeof setTimeout> | null = null;

    return function (this: any, ...args: Parameters<T>): void {
        const context = this;

        if (timeout !== null) {
            clearTimeout(timeout);
        }

        timeout = setTimeout(() => {
            func.apply(context, args);
            timeout = null;
        }, wait);
    };
}

export function isValidImageExtension(extension: string | undefined): extension is FileExtension {
    return extension !== undefined && ['jpg', 'png', 'webp'].includes(extension.toLowerCase());
}

export function extractFileName(path: string): string | undefined {
    return path.split('/').pop();
}

export function extractFileExtension(fileName: string): string | undefined {
    const parts = fileName.split('.');
    return parts.length > 1 ? parts.pop()?.toLowerCase() : undefined;
}

export function removeFileExtension(fileName: string): string {
    const lastDotIndex = fileName.lastIndexOf('.');
    return lastDotIndex > 0 ? fileName.substring(0, lastDotIndex) : fileName;
}

export function escapeRegExp(string: string): string {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function createDocumentFragment(): DocumentFragment {
    return document.createDocumentFragment();
}