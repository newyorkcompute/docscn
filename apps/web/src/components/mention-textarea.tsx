'use client';

import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type TextareaHTMLAttributes,
} from 'react';
import { splitMentions } from '@docscn/sdk';
import { cn } from '@docscn/ui';

const maxSuggestions = 6;

/** The "@..." text being typed at the caret, if any. */
function getMentionQuery(value: string, caret: number) {
  const match = /(?:^|[^\p{L}\p{N}_.])@([^@\n]{0,40})$/u.exec(
    value.slice(0, caret),
  );

  return match
    ? { start: caret - (match[1]?.length ?? 0), text: match[1] ?? '' }
    : undefined;
}

interface MentionTextareaProps extends Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'onChange' | 'value'
> {
  /** Names to suggest after "@". */
  names: string[];
  value: string;
  wrapperClassName?: string;
  onValueChange: (value: string) => void;
}

export function MentionTextarea({
  names,
  value,
  wrapperClassName,
  onKeyDown,
  onValueChange,
  ...props
}: MentionTextareaProps) {
  const listId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<{ start: number; text: string }>();
  const [activeIndex, setActiveIndex] = useState(0);
  const suggestions = query
    ? names
        .filter((name) =>
          name.toLowerCase().startsWith(query.text.toLowerCase()),
        )
        .slice(0, maxSuggestions)
    : [];
  const isOpen = suggestions.length > 0;

  function updateQuery(element: HTMLTextAreaElement) {
    setQuery(getMentionQuery(element.value, element.selectionStart));
    setActiveIndex(0);
  }

  function insert(name: string) {
    if (!query) {
      return;
    }

    const end = query.start + query.text.length;
    const caret = query.start + name.length + 1;

    onValueChange(
      `${value.slice(0, query.start)}${name} ${value.slice(end).replace(/^ /, '')}`,
    );
    setQuery(undefined);
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(caret, caret);
    });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (isOpen) {
      const activeName = suggestions[activeIndex];

      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex(
          (current) =>
            (current +
              (event.key === 'ArrowDown' ? 1 : -1) +
              suggestions.length) %
            suggestions.length,
        );
        return;
      }

      if ((event.key === 'Enter' || event.key === 'Tab') && activeName) {
        event.preventDefault();
        insert(activeName);
        return;
      }

      if (event.key === 'Escape') {
        // Close only the suggestions, not the composer around them.
        event.preventDefault();
        event.stopPropagation();
        setQuery(undefined);
        return;
      }
    }

    onKeyDown?.(event);
  }

  return (
    <div className={cn('relative', wrapperClassName)}>
      <textarea
        {...props}
        aria-activedescendant={isOpen ? `${listId}-${activeIndex}` : undefined}
        aria-autocomplete="list"
        aria-controls={isOpen ? listId : undefined}
        ref={textareaRef}
        value={value}
        onBlur={() => setQuery(undefined)}
        onChange={(event) => {
          onValueChange(event.target.value);
          updateQuery(event.target);
        }}
        onClick={(event) => updateQuery(event.currentTarget)}
        onKeyDown={handleKeyDown}
      />
      {isOpen ? (
        <ul
          aria-label="People and agents to mention"
          className="app-popover absolute left-0 top-full z-20 mt-1 w-56 overflow-hidden rounded-xl p-1 text-sm text-popover-foreground shadow-xl"
          id={listId}
          role="listbox"
        >
          {suggestions.map((name, index) => (
            <li
              aria-selected={index === activeIndex}
              className={cn(
                'cursor-pointer truncate rounded-lg px-3 py-2',
                index === activeIndex && 'bg-secondary',
              )}
              id={`${listId}-${index}`}
              key={name}
              role="option"
              onMouseDown={(event) => {
                // Keep focus in the textarea so its blur does not close this.
                event.preventDefault();
                insert(name);
              }}
              onMouseEnter={() => setActiveIndex(index)}
            >
              @{name}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function MentionText({
  className,
  names,
  text,
}: {
  className?: string;
  names: string[];
  text: string;
}) {
  return splitMentions(text, names).map((part, index) =>
    part.mention ? (
      <span className={cn('font-medium text-primary', className)} key={index}>
        {part.text}
      </span>
    ) : (
      part.text
    ),
  );
}
