import * as React from "react";
import { MagnifyingGlass, X } from "@phosphor-icons/react";
import { Input } from "@hris-app/ui/components/input";
import { useDebounce } from "@/hooks/use-debounce";

interface SearchInputProps {
  onSearch: (value: string) => void;
  placeholder?: string;
  delay?: number;
  className?: string;
}

export function SearchInput({
  onSearch,
  placeholder = "Search...",
  delay = 300,
  className,
}: SearchInputProps) {
  const [value, setValue] = React.useState("");
  const debounced = useDebounce(value, delay);

  React.useEffect(() => {
    onSearch(debounced);
  }, [debounced, onSearch]);

  return (
    <div className="relative">
      <MagnifyingGlass
        size={14}
        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        className={`pl-7 pr-7 ${className ?? ""}`}
      />
      {value && (
        <button
          type="button"
          onClick={() => setValue("")}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm text-muted-foreground hover:text-foreground"
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
}
