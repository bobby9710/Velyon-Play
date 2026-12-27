import { GENRES, type Genre } from './types';

interface Props {
  value: Genre;
  onChange: (g: Genre) => void;
}

export function GenreChips({ value, onChange }: Props) {
  return (
    <div className="vm-chips" role="tablist" aria-label="Gêneros musicais">
      {GENRES.map((g) => (
        <button data-focusable
          key={g}
          role="tab"
          aria-selected={g === value}
          className={`vm-chip ${g === value ? 'vm-chip--active' : ''}`}
          onClick={() => onChange(g)}
        >
          {g}
        </button>
      ))}
    </div>
  );
}
