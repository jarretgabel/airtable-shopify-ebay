import { useState, type ClipboardEvent, type DragEvent } from 'react';
import { screenshotFilesFrom } from '@/services/issueScreenshots';

/**
 * Handlers for an element that takes images pasted from the clipboard or dropped on it.
 * Text pastes pass through untouched, so text fields inside keep working.
 */
export function useImageDropPaste({ disabled, onFiles }: { disabled?: boolean; onFiles: (files: File[]) => void }) {
  const [dragActive, setDragActive] = useState(false);
  const take = (files: File[]) => { if (files.length > 0) onFiles(files); };

  return {
    dragActive: dragActive && !disabled,
    handlers: {
      onPaste: (event: ClipboardEvent<HTMLElement>) => {
        if (disabled) return;
        const files = screenshotFilesFrom(event.clipboardData);
        if (files.length === 0) return;
        event.preventDefault();
        take(files);
      },
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (disabled || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragActive(true);
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragActive(false);
        if (!disabled) take(screenshotFilesFrom(event.dataTransfer));
      },
    },
  };
}
