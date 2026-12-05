import type { ReactNode } from 'react';

export const SLIDER_MIN_ITEMS = 6;

/** Horizontally scrollable product row with a "show all" button. Hidden when there are too few items. */
export function HomeProductSlider<T extends { id: string }>({
  title,
  items,
  onShowAll,
  renderItem,
  testId,
  minItems = SLIDER_MIN_ITEMS,
}: {
  title: string;
  items: T[];
  onShowAll: () => void;
  renderItem: (item: T) => ReactNode;
  testId: string;
  minItems?: number;
}) {
  if (items.length < minItems) return null;
  return (
    <section className="space-y-2.5" data-testid={testId}>
      <div className="px-4 flex items-center justify-between gap-2">
        <h2 className="text-sm md:text-base font-bold text-[#252A28]">{title}</h2>
        <button
          type="button"
          onClick={onShowAll}
          className="min-h-[34px] px-3 rounded-full border border-[#153D35]/30 bg-white text-[11px] font-bold text-[#153D35] cursor-pointer"
          data-testid={`${testId}-all`}
        >
          عرض الكل
        </button>
      </div>
      <div
        className="flex gap-3 overflow-x-auto px-4 pb-1 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        data-testid={`${testId}-row`}
      >
        {items.map((item) => (
          <div key={item.id} className="snap-start shrink-0 w-[46%] md:w-[23%]">
            {renderItem(item)}
          </div>
        ))}
      </div>
    </section>
  );
}
