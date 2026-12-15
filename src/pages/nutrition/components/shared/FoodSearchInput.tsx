import { Search } from 'lucide-react';
import { memo } from 'react';
import '../../nutrition.css';

interface FoodSearchInputProps {
  value: string;
  onChange: (q: string) => void;
  /** Visual treatment: 'sheet' (surface-2 fill for the Add sheet) or
   *  'panel' (surface fill for the library list). */
  variant?: 'sheet' | 'panel';
  placeholder?: string;
}

/**
 * Single search input shared by AddMealModal and FoodLibrary.
 * RTL-correct: icon anchored at logical `end`, text aligned to `start`, 48px touch height.
 */
export const FoodSearchInput = memo(function FoodSearchInput({
  value,
  onChange,
  variant = 'sheet',
  placeholder = 'חפשו מזון...',
}: FoodSearchInputProps) {
  const isSheet = variant === 'sheet';
  return (
    <div className="relative">
      <Search
        size={16}
        className="absolute top-1/2 -translate-y-1/2 end-4 pointer-events-none"
        style={{ color: 'var(--fs-muted)' }}
        aria-hidden="true"
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={`nut-search-input focus-ring ${
          isSheet ? 'nut-search-input--sheet' : 'nut-search-input--panel'
        }`}
      />
    </div>
  );
});
