import { useState, type KeyboardEvent, type ReactNode } from 'react';

/** Simpelt tag-input: skriv + Enter/komma for at tilføje, ✕ for at fjerne. */
export function TagInput({
  tags,
  onChange,
  placeholder,
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
}): ReactNode {
  const [draft, setDraft] = useState('');

  const add = (raw: string): void => {
    const value = raw.trim().replace(/,$/, '').trim();
    if (value && !tags.includes(value)) onChange([...tags, value]);
    setDraft('');
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add(draft);
    } else if (e.key === 'Backspace' && !draft && tags.length > 0) {
      onChange(tags.slice(0, -1));
    }
  };

  return (
    <div>
      <input
        value={draft}
        placeholder={placeholder ?? 'Skriv et søgeord og tryk Enter'}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKey}
        onBlur={() => draft && add(draft)}
      />
      {tags.length > 0 && (
        <div className="tag-input-tags">
          {tags.map((tag) => (
            <span className="tag-pill" key={tag}>
              {tag}
              <button onClick={() => onChange(tags.filter((t) => t !== tag))} aria-label={`Fjern ${tag}`}>
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
