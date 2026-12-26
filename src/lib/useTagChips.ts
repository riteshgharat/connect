import { useState, type KeyboardEvent } from 'react';

export function mergeUniqueTags(existing: string[], raw: string, maxTags: number): string[] {
  const next = [...existing];
  for (const item of raw.split(',')) {
    const clean = item.trim().slice(0, 32);
    if (!clean || next.length >= maxTags) continue;
    if (!next.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      next.push(clean);
    }
  }
  return next;
}

export function useTagChips(initialTags: string[] = [], maxTags = 8) {
  const [tags, setTags] = useState<string[]>(initialTags);
  const [draft, setDraft] = useState('');

  const addFromText = (raw: string) => {
    if (!raw.trim()) return;
    setTags((prev) => mergeUniqueTags(prev, raw, maxTags));
  };

  const handleChange = (value: string) => {
    if (value.includes(',')) {
      const parts = value.split(',');
      const trailing = parts.pop() ?? '';
      addFromText(parts.join(','));
      setDraft(trailing);
      return;
    }
    setDraft(value);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (draft.trim()) {
        addFromText(draft);
        setDraft('');
      }
      return;
    }
    if (e.key === 'Backspace' && !draft && tags.length > 0) {
      setTags((prev) => prev.slice(0, -1));
    }
  };

  const removeAt = (index: number) => {
    setTags((prev) => prev.filter((_, idx) => idx !== index));
  };

  const flush = (): string[] => (draft.trim() ? mergeUniqueTags(tags, draft, maxTags) : tags);

  const reset = (nextTags: string[] = []) => {
    setTags(nextTags);
    setDraft('');
  };

  return {
    tags,
    draft,
    setDraft,
    addFromText,
    handleChange,
    handleKeyDown,
    removeAt,
    flush,
    reset,
  };
}
