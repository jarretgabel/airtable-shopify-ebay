import { useEffect, useRef, useState } from 'react';
import {
  detailDisclosureBodyClass,
  detailDisclosureClass,
  detailDisclosureSummaryClass,
} from '@/components/tabs/uiClasses';
import {
  deleteEbayTemplateCopy,
  loadEbayTemplateCopyLibrary,
  saveEbayTemplateCopy,
} from '@/services/ebayTemplateCopyLibrary';

export interface EbayTemplateCopyWysiwygEditorProps {
  fieldName: string;
  value: string;
  setFormValue: (fieldName: string, value: string) => void;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  label?: string;
  helperText?: string;
  enableTemplateLibrary?: boolean;
}

const toolbarButtonClass = 'inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--line)] text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50';
const editorSurfaceClass = 'ebay-template-copy-editor min-h-[180px] w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-blue-400/30 disabled:cursor-not-allowed disabled:opacity-70 [&_a]:underline [&_a]:decoration-blue-600 [&_a]:underline-offset-2 [&_a]:decoration-2 [&_a:focus-visible]:outline-none [&_a:focus-visible]:ring-2 [&_a:focus-visible]:rounded-sm';
const sourceEditorSurfaceClass = `${editorSurfaceClass} text-slate-900`;

function applyIframeEditorStyles(doc: Document): void {
  const style = doc.createElement('style');
  style.textContent = 'body { color: #0f172a; }';
  doc.head?.appendChild(style);
}

function IconBold() {
  return <span aria-hidden="true" className="text-sm font-black">B</span>;
}

function IconItalic() {
  return <span aria-hidden="true" className="text-sm italic font-semibold">I</span>;
}

function IconUnderline() {
  return <span aria-hidden="true" className="text-sm underline font-semibold">U</span>;
}

function IconBulletedList() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.5">
      <circle cx="3" cy="4" r="1" fill="currentColor" />
      <circle cx="3" cy="8" r="1" fill="currentColor" />
      <circle cx="3" cy="12" r="1" fill="currentColor" />
      <path d="M6 4h7M6 8h7M6 12h7" />
    </svg>
  );
}

function IconNumberedList() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.5">
      <path d="M2.5 4h1.5v2M2.5 6h2" />
      <path d="M2.3 10.2c0-.8.7-1.2 1.4-1.2.8 0 1.3.4 1.3 1 0 .6-.3.9-1.1 1.5l-1 .7h2.2" />
      <path d="M6 4h7M6 8h7M6 12h7" />
    </svg>
  );
}

function IconLink() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.5">
      <path d="M6.2 9.8 4.6 11.4a2 2 0 1 1-2.8-2.8l1.6-1.6" />
      <path d="M9.8 6.2 11.4 4.6a2 2 0 1 1 2.8 2.8l-1.6 1.6" />
      <path d="m6 10 4-4" />
      <path d="M12.5 1.5v3M11 3h3" strokeLinecap="round" />
    </svg>
  );
}

function IconUnlink() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.5">
      <path d="M3.4 10.8 2 12.2a2 2 0 1 1-2.8-2.8L.6 8" />
      <path d="M12.6 5.2 14 3.8a2 2 0 1 0-2.8-2.8L9.8 2.4" />
      <path d="M5.6 10.4 10.4 5.6" strokeDasharray="2 2" />
      <path d="M11.2 10.8 14.8 14.4M14.8 10.8 11.2 14.4" strokeLinecap="round" />
    </svg>
  );
}

function IconAlignLeft() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.5">
      <path d="M2 3h11M2 6h7M2 9h11M2 12h7" />
    </svg>
  );
}

function IconAlignCenter() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.5">
      <path d="M2 3h12M4 6h8M2 9h12M4 12h8" />
    </svg>
  );
}

function IconAlignRight() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.5">
      <path d="M3 3h11M7 6h7M3 9h11M7 12h7" />
    </svg>
  );
}

function IconSourceMode() {
  return <span aria-hidden="true" className="text-[10px] font-semibold">&lt;/&gt;</span>;
}

function IconVisualMode() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.5">
      <path d="M1.5 8s2.2-4 6.5-4 6.5 4 6.5 4-2.2 4-6.5 4-6.5-4-6.5-4Z" />
      <circle cx="8" cy="8" r="1.8" />
    </svg>
  );
}

function normalizeEditorHtml(rawHtml: string): string {
  const trimmed = rawHtml.trim();
  if (!trimmed || trimmed === '<br>' || trimmed === '<div><br></div>' || trimmed === '<p><br></p>') {
    return '<p><br></p>';
  }

  if (/^\s*(<!doctype\s+html|<html\b)/i.test(trimmed)) {
    return trimmed;
  }

  return normalizeInlineFormattingTags(rawHtml);
}

function normalizeInlineFormattingTags(rawHtml: string): string {
  if (typeof document === 'undefined') return rawHtml;

  const container = document.createElement('div');
  container.innerHTML = rawHtml;

  // The template's `w` class forces italic+bold. Remove it so toolbar styles are authoritative.
  const forcedEmphasisNodes = Array.from(container.querySelectorAll('.w'));
  for (const node of forcedEmphasisNodes) {
    node.classList.remove('w');
    if (!node.className.trim()) {
      node.removeAttribute('class');
    }
  }

  const replaceElementWithChildren = (element: Element) => {
    const fragment = document.createDocumentFragment();
    while (element.firstChild) {
      fragment.appendChild(element.firstChild);
    }
    element.replaceWith(fragment);
  };

  // Some browsers emit <strong><span style="font-weight: normal">...</span></strong>
  // when un-bold is applied. Collapse this to plain content so un-bold persists.
  const strongNodes = Array.from(container.querySelectorAll('strong, b'));
  for (const strongNode of strongNodes) {
    if (strongNode.childNodes.length !== 1) continue;
    const onlyChild = strongNode.firstChild;
    if (!(onlyChild instanceof HTMLSpanElement)) continue;

    const styleText = (onlyChild.getAttribute('style') ?? '').toLowerCase();
    const hasNormalWeight = /font-weight\s*:\s*(normal|[1-5]00)/.test(styleText);
    if (!hasNormalWeight) continue;

    replaceElementWithChildren(onlyChild);
    replaceElementWithChildren(strongNode);
  }

  const spanNodes = Array.from(container.querySelectorAll('span[style]'));
  for (const node of spanNodes) {
    const styleText = (node.getAttribute('style') ?? '').toLowerCase();
    const hasBold = /font-weight\s*:\s*(bold|[6-9]00)/.test(styleText);
    const hasNormalWeight = /font-weight\s*:\s*(normal|[1-5]00)/.test(styleText);
    const hasItalic = /font-style\s*:\s*italic/.test(styleText);
    const hasUnderline = /text-decoration\s*:\s*underline/.test(styleText);

    if (!hasBold && !hasItalic && !hasUnderline) {
      if (hasNormalWeight) {
        replaceElementWithChildren(node);
      }
      continue;
    }

    let replacement: Element = node;

    if (hasBold) {
      const strong = document.createElement('strong');
      strong.innerHTML = replacement.innerHTML;
      replacement = strong;
    }

    if (hasItalic) {
      const em = document.createElement('em');
      em.innerHTML = replacement.innerHTML;
      replacement = em;
    }

    if (hasUnderline) {
      const u = document.createElement('u');
      u.innerHTML = replacement.innerHTML;
      replacement = u;
    }

    node.replaceWith(replacement);
  }

  return container.innerHTML;
}

function applyEditorCommand(command: string, targetDocument?: Document | null) {
  const doc = targetDocument ?? (typeof document !== 'undefined' ? document : null);
  if (!doc) return;
  doc.execCommand(command, false);
}

function applyEditorCommandWithValue(command: string, value: string, targetDocument?: Document | null) {
  const doc = targetDocument ?? (typeof document !== 'undefined' ? document : null);
  if (!doc) return;
  doc.execCommand(command, false, value);
}

function applyTextColor(value: string, targetDocument?: Document | null, savedRange?: Range | null) {
  const doc = targetDocument ?? (typeof document !== 'undefined' ? document : null);
  if (!doc) return;
  const selection = doc.defaultView?.getSelection();
  if (!selection) return;
  const range = savedRange?.cloneRange()
    ?? (selection.rangeCount > 0 && !selection.isCollapsed ? selection.getRangeAt(0).cloneRange() : null);
  if (!range) return;
  const coloredText = doc.createElement('span');
  coloredText.style.color = value;
  coloredText.appendChild(range.extractContents());
  range.insertNode(coloredText);

  selection.removeAllRanges();
  const nextRange = doc.createRange();
  nextRange.selectNodeContents(coloredText);
  selection.addRange(nextRange);
}

function preventToolbarMouseDown(event: React.MouseEvent<HTMLButtonElement>) {
  // Keep the current contentEditable selection so formatting applies to the selected text.
  event.preventDefault();
}

export function EbayTemplateCopyWysiwygEditor({
  fieldName,
  value,
  setFormValue,
  onValueChange,
  disabled = false,
  label = 'Advanced: eBay Template Copy',
  helperText = 'WYSIWYG editor for the full eBay Body HTML. Rich edits apply directly to the complete template markup.',
  enableTemplateLibrary = false,
}: EbayTemplateCopyWysiwygEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const savedSelectionRef = useRef<Range | null>(null);
  const lastRenderedScopedHtmlRef = useRef<string>('');
  const latestFullHtmlRef = useRef<string>(value);
  const [sourceMode, setSourceMode] = useState(false);
  const [iframeHeight, setIframeHeight] = useState(560);
  const [selectedTextColor, setSelectedTextColor] = useState('#cc0000');
  const [templateEntries, setTemplateEntries] = useState(() => enableTemplateLibrary ? loadEbayTemplateCopyLibrary() : []);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templateName, setTemplateName] = useState('');

  const editorHtml = value.trim() || '<p><br></p>';
  const isFullHtmlDocument = /^\s*(<!doctype\s+html|<html\b)/i.test(editorHtml);

  const getIframeDocument = () => iframeRef.current?.contentDocument ?? null;

  const getIframeSelection = () => iframeRef.current?.contentWindow?.getSelection() ?? null;

  const getIframeHtml = () => {
    const doc = getIframeDocument();
    if (!doc) return '';
    return doc.documentElement?.outerHTML?.trim() || '';
  };

  const measureIframeHeight = () => {
    const doc = getIframeDocument();
    if (!doc) return;
    const bodyHeight = doc.body?.scrollHeight ?? 0;
    const htmlHeight = doc.documentElement?.scrollHeight ?? 0;
    const next = Math.max(bodyHeight, htmlHeight, 360);
    if (next !== iframeHeight) {
      setIframeHeight(next);
    }
  };

  useEffect(() => {
    latestFullHtmlRef.current = value;
  }, [value]);

  useEffect(() => {
    if (isFullHtmlDocument && !sourceMode) return;
    const editor = editorRef.current;
    if (!editor) return;
    if (document.activeElement === editor) return;
    if (editor.innerHTML === editorHtml) return;
    editor.innerHTML = editorHtml;
    lastRenderedScopedHtmlRef.current = editorHtml;
  }, [editorHtml, sourceMode, isFullHtmlDocument]);

  useEffect(() => {
    if (!isFullHtmlDocument || sourceMode) return;
    const iframe = iframeRef.current;
    if (!iframe) return;

    const doc = iframe.contentDocument;
    if (!doc) return;

    // Only rewrite iframe when source value changed externally.
    if (lastRenderedScopedHtmlRef.current === editorHtml) return;

    doc.open();
    doc.write(editorHtml);
    doc.close();
    applyIframeEditorStyles(doc);
    try {
      doc.designMode = disabled ? 'off' : 'on';
    } catch {
      // Ignore browser restrictions and keep best-effort editing.
    }
    lastRenderedScopedHtmlRef.current = editorHtml;

    const onInput = () => {
      latestFullHtmlRef.current = getIframeHtml() || latestFullHtmlRef.current;
      measureIframeHeight();
    };
    const onBlur = () => {
      const next = getIframeHtml();
      if (next) {
        commitEditorHtml(next);
      }
      measureIframeHeight();
    };
    const onSelectionChange = () => {
      saveEditorSelection();
      measureIframeHeight();
    };

    doc.addEventListener('input', onInput);
    doc.addEventListener('mouseup', onSelectionChange);
    doc.addEventListener('keyup', onSelectionChange);
    doc.addEventListener('focusin', onSelectionChange);
    doc.addEventListener('focusout', onBlur);
    measureIframeHeight();

    return () => {
      doc.removeEventListener('input', onInput);
      doc.removeEventListener('mouseup', onSelectionChange);
      doc.removeEventListener('keyup', onSelectionChange);
      doc.removeEventListener('focusin', onSelectionChange);
      doc.removeEventListener('focusout', onBlur);
    };
  }, [editorHtml, sourceMode, isFullHtmlDocument, disabled]);

  const commitEditorHtml = (nextHtml: string) => {
    const normalizedHtml = normalizeEditorHtml(nextHtml);
    lastRenderedScopedHtmlRef.current = normalizedHtml;
    latestFullHtmlRef.current = normalizedHtml;
    setFormValue(fieldName, normalizedHtml);
    onValueChange?.(normalizedHtml);
  };

  const saveEditorSelection = () => {
    if (isFullHtmlDocument && !sourceMode) {
      const iframeSelection = getIframeSelection();
      if (!iframeSelection || iframeSelection.rangeCount === 0) return;
      savedSelectionRef.current = iframeSelection.getRangeAt(0).cloneRange();
      return;
    }

    if (typeof window === 'undefined') return;
    const selection = window.getSelection();
    const editor = editorRef.current;
    if (!selection || selection.rangeCount === 0 || !editor) return;

    const range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return;
    savedSelectionRef.current = range.cloneRange();
  };

  const restoreEditorSelection = () => {
    const range = savedSelectionRef.current;
    if (!range) return;

    if (isFullHtmlDocument && !sourceMode) {
      const iframeSelection = getIframeSelection();
      if (!iframeSelection) return;
      iframeSelection.removeAllRanges();
      iframeSelection.addRange(range);
      return;
    }

    if (typeof window === 'undefined') return;
    const selection = window.getSelection();
    if (!selection) return;
    selection.removeAllRanges();
    selection.addRange(range);
  };

  const runToolbarCommand = (command: string, commandValue?: string) => {
    if (disabled || sourceMode) return;
    const targetDocument = isFullHtmlDocument ? getIframeDocument() : (typeof document !== 'undefined' ? document : null);
    if (!targetDocument) return;

    if (isFullHtmlDocument) {
      iframeRef.current?.contentWindow?.focus();
    } else {
      const editor = editorRef.current;
      if (!editor) return;
      editor.focus();
    }
    restoreEditorSelection();

    // Prefer semantic tags (<strong>/<em>/<u>) over inline style spans.
    applyEditorCommandWithValue('styleWithCSS', 'false', targetDocument);

    if (typeof commandValue === 'string') {
      applyEditorCommandWithValue(command, commandValue, targetDocument);
    } else {
      applyEditorCommand(command, targetDocument);
    }

    saveEditorSelection();
    const nextHtml = isFullHtmlDocument
      ? getIframeHtml()
      : (editorRef.current?.innerHTML ?? '');
    commitEditorHtml(nextHtml);
  };

  const runColorCommand = (colorValue: string) => {
    if (disabled || sourceMode) return;
    const targetDocument = isFullHtmlDocument ? getIframeDocument() : (typeof document !== 'undefined' ? document : null);
    if (!targetDocument) return;

    if (isFullHtmlDocument) {
      iframeRef.current?.contentWindow?.focus();
    } else {
      const editor = editorRef.current;
      if (!editor) return;
      editor.focus();
    }
    restoreEditorSelection();
    applyTextColor(colorValue, targetDocument, savedSelectionRef.current);
    saveEditorSelection();

    const nextHtml = isFullHtmlDocument
      ? getIframeHtml()
      : (editorRef.current?.innerHTML ?? '');
    commitEditorHtml(nextHtml);
  };

  return (
    <details className={`${detailDisclosureClass} col-span-1 md:col-span-2`} open>
      <summary className={detailDisclosureSummaryClass}>{label}</summary>
      <div className={`${detailDisclosureBodyClass} flex flex-col gap-3`}>
        <p className="m-0 text-[0.74rem] leading-5 text-[var(--muted)]">{helperText}</p>

        {enableTemplateLibrary ? (
          <div className="grid grid-cols-1 gap-2 border-b border-[var(--line)] pb-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto]">
            <select
              className="min-h-9 rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 text-sm text-[var(--ink)]"
              value={selectedTemplateId}
              onChange={(event) => setSelectedTemplateId(event.target.value)}
              disabled={disabled}
              aria-label="Saved eBay copy template"
            >
              <option value="">Select saved copy</option>
              {templateEntries.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
            <button
              type="button"
              className="min-h-9 rounded-md border border-[var(--line)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-50"
              disabled={disabled || !selectedTemplateId}
              onClick={() => {
                const selected = templateEntries.find((entry) => entry.id === selectedTemplateId);
                if (!selected) return;
                setTemplateName(selected.name);
                commitEditorHtml(selected.html);
              }}
            >
              Load
            </button>
            <input
              className="min-h-9 rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 text-sm text-[var(--ink)]"
              value={templateName}
              onChange={(event) => setTemplateName(event.target.value)}
              placeholder="Template name"
              disabled={disabled}
              aria-label="eBay copy template name"
            />
            <div className="flex gap-2">
              <button
                type="button"
                className="min-h-9 rounded-md bg-[var(--accent)] px-3 text-sm font-semibold text-[var(--accent-ink)] disabled:opacity-50"
                disabled={disabled || !templateName.trim() || !value.trim()}
                onClick={() => {
                  const next = saveEbayTemplateCopy(templateName, value);
                  setTemplateEntries(next);
                  setSelectedTemplateId(next.find((entry) => entry.name.toLowerCase() === templateName.trim().toLowerCase())?.id ?? '');
                }}
              >
                Save
              </button>
              <button
                type="button"
                className="min-h-9 rounded-md border border-rose-400 px-3 text-sm font-semibold text-[var(--chip-danger-ink)] disabled:opacity-50"
                disabled={disabled || !selectedTemplateId}
                onClick={() => {
                  setTemplateEntries(deleteEbayTemplateCopy(selectedTemplateId));
                  setSelectedTemplateId('');
                  setTemplateName('');
                }}
              >
                Delete
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={toolbarButtonClass} title="Bold" aria-label="Bold" onMouseDown={preventToolbarMouseDown} onClick={() => runToolbarCommand('bold')} disabled={disabled || sourceMode}><IconBold /></button>
          <button type="button" className={toolbarButtonClass} title="Italic" aria-label="Italic" onMouseDown={preventToolbarMouseDown} onClick={() => runToolbarCommand('italic')} disabled={disabled || sourceMode}><IconItalic /></button>
          <button type="button" className={toolbarButtonClass} title="Underline" aria-label="Underline" onMouseDown={preventToolbarMouseDown} onClick={() => runToolbarCommand('underline')} disabled={disabled || sourceMode}><IconUnderline /></button>
          <button type="button" className={toolbarButtonClass} title="Bulleted list" aria-label="Bulleted list" onMouseDown={preventToolbarMouseDown} onClick={() => runToolbarCommand('insertUnorderedList')} disabled={disabled || sourceMode}><IconBulletedList /></button>
          <button type="button" className={toolbarButtonClass} title="Numbered list" aria-label="Numbered list" onMouseDown={preventToolbarMouseDown} onClick={() => runToolbarCommand('insertOrderedList')} disabled={disabled || sourceMode}><IconNumberedList /></button>
          <button
            type="button"
            className={`${toolbarButtonClass} border-[var(--accent)]/50 text-[var(--accent)]`}
            title="Insert link"
            aria-label="Insert link"
            onMouseDown={preventToolbarMouseDown}
            onClick={() => {
              if (disabled || sourceMode) return;
              const nextUrl = typeof window !== 'undefined' ? window.prompt('Enter URL', 'https://')?.trim() ?? '' : '';
              if (!nextUrl) return;
              runToolbarCommand('createLink', nextUrl);
            }}
            disabled={disabled || sourceMode}
          >
            <IconLink />
          </button>
          <button type="button" className={`${toolbarButtonClass} border-rose-300 text-rose-700 hover:border-rose-500 hover:text-rose-800`} title="Remove link" aria-label="Remove link" onMouseDown={preventToolbarMouseDown} onClick={() => runToolbarCommand('unlink')} disabled={disabled || sourceMode}><IconUnlink /></button>
          <button type="button" className={toolbarButtonClass} title="Align left" aria-label="Align left" onMouseDown={preventToolbarMouseDown} onClick={() => runToolbarCommand('justifyLeft')} disabled={disabled || sourceMode}><IconAlignLeft /></button>
          <button type="button" className={toolbarButtonClass} title="Align center" aria-label="Align center" onMouseDown={preventToolbarMouseDown} onClick={() => runToolbarCommand('justifyCenter')} disabled={disabled || sourceMode}><IconAlignCenter /></button>
          <button type="button" className={toolbarButtonClass} title="Align right" aria-label="Align right" onMouseDown={preventToolbarMouseDown} onClick={() => runToolbarCommand('justifyRight')} disabled={disabled || sourceMode}><IconAlignRight /></button>
          <label
            className={`${toolbarButtonClass} relative overflow-hidden`}
            title="Choose text color"
            aria-label="Choose text color"
            onMouseDown={(event) => {
              preventToolbarMouseDown(event as unknown as React.MouseEvent<HTMLButtonElement>);
              saveEditorSelection();
            }}
          >
            <span
              aria-hidden="true"
              className="h-4 w-4 rounded-sm border border-white/35 shadow-[inset_0_0_0_1px_rgba(0,0,0,.18)]"
              style={{ backgroundColor: selectedTextColor }}
            />
            <input
              type="color"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              value={selectedTextColor}
              disabled={disabled || sourceMode}
              onChange={(event) => {
                const nextColor = event.target.value;
                setSelectedTextColor(nextColor);
                runColorCommand(nextColor);
              }}
            />
          </label>
          <button type="button" className={toolbarButtonClass} title={sourceMode ? 'Switch to visual mode' : 'Switch to HTML source mode'} aria-label={sourceMode ? 'Switch to visual mode' : 'Switch to HTML source mode'} onClick={() => setSourceMode((current) => !current)} disabled={disabled}>{sourceMode ? <IconVisualMode /> : <IconSourceMode />}</button>
        </div>

        {sourceMode ? (
          <textarea
            className={`${sourceEditorSurfaceClass} resize-y font-mono leading-[1.4]`}
            style={{ color: '#0f172a' }}
            value={editorHtml}
            onChange={(event) => commitEditorHtml(event.target.value)}
            disabled={disabled}
            aria-label="eBay body HTML source"
          />
        ) : (
          isFullHtmlDocument ? (
            <iframe
              ref={iframeRef}
              title="eBay body HTML visual editor"
              className="w-full rounded-xl border border-[var(--line)] bg-white"
              style={{ height: `${iframeHeight}px` }}
              sandbox="allow-same-origin"
              onLoad={() => {
                const doc = getIframeDocument();
                if (!doc) return;
                try {
                  doc.designMode = disabled ? 'off' : 'on';
                } catch {
                  // Ignore browser restrictions.
                }
                measureIframeHeight();
              }}
            />
          ) : (
            <div
              ref={editorRef}
              className={`${editorSurfaceClass} leading-[1.5]`}
              style={{ color: '#0f172a' }}
              contentEditable={!disabled}
              suppressContentEditableWarning
              onMouseUp={saveEditorSelection}
              onKeyUp={saveEditorSelection}
              onFocus={saveEditorSelection}
              onInput={(event) => commitEditorHtml((event.currentTarget as HTMLDivElement).innerHTML)}
              onBlur={(event) => commitEditorHtml((event.currentTarget as HTMLDivElement).innerHTML)}
              aria-label="eBay body HTML visual editor"
              role="textbox"
            />
          )
        )}
      </div>
    </details>
  );
}