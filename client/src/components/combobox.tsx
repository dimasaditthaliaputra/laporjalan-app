import { useState } from 'react';
import { Check, ChevronsUpDown, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export interface Option {
  value: string;
  label: string;
  hint?: string; // keterangan kecil di sebelah kanan, ikut dicari
  disabled?: boolean;
}

interface BaseProps {
  id?: string;
  options: Option[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  invalid?: boolean;
  'aria-label'?: string;
}

// Dropdown berpencarian (combobox): ketik untuk menyaring, panah atas/bawah + Enter untuk memilih, Esc menutup.
// Pengganti <select>; nilai kosong ("") dipakai untuk pilihan "Semua"/"Belum dipilih".
export function Combobox({
  id, value, onChange, options, placeholder = 'Pilih…', searchPlaceholder = 'Cari…', emptyText = 'Tidak ada hasil.',
  disabled, className, invalid, ...rest
}: BaseProps & { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          aria-label={rest['aria-label']}
          disabled={disabled}
          className={cn('w-full justify-between px-3 font-normal', !selected && 'text-muted-foreground', className)}
        >
          <span className="truncate">{selected ? selected.label : placeholder}</span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-52 p-0">
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.value || '__kosong'}
                  value={`${o.label} ${o.hint ?? ''}`}
                  disabled={o.disabled}
                  onSelect={() => { onChange(o.value); setOpen(false); }}
                >
                  <Check className={cn('size-4', o.value === value ? 'opacity-100' : 'opacity-0')} aria-hidden />
                  <span className="flex-1 truncate">{o.label}</span>
                  {o.hint && <span className="text-xs text-muted-foreground">{o.hint}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// Pilihan jamak berpencarian (mis. wilayah tugas): daftar tetap terbuka saat memilih; pilihan tampil sebagai lencana yang bisa dilepas.
export function MultiCombobox({
  id, value, onChange, options, placeholder = 'Pilih…', searchPlaceholder = 'Cari…', emptyText = 'Tidak ada hasil.',
  disabled, className, ...rest
}: BaseProps & { value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  const label = (v: string) => options.find((o) => o.value === v)?.label ?? v;

  return (
    <div className={cn('grid gap-2', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-label={rest['aria-label']}
            disabled={disabled}
            className={cn('w-full justify-between px-3 font-normal', value.length === 0 && 'text-muted-foreground')}
          >
            <span className="truncate">{value.length ? `${value.length} dipilih` : placeholder}</span>
            <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-60 p-0">
          <Command>
            <CommandInput placeholder={searchPlaceholder} />
            <CommandList>
              <CommandEmpty>{emptyText}</CommandEmpty>
              <CommandGroup>
                <CommandItem value="pilih semua" onSelect={() => onChange(options.filter((o) => !o.disabled).map((o) => o.value))}>
                  <span className="font-medium">Pilih semua</span>
                </CommandItem>
                <CommandItem value="kosongkan pilihan" onSelect={() => onChange([])}>
                  <span className="font-medium">Kosongkan</span>
                </CommandItem>
              </CommandGroup>
              <CommandGroup>
                {options.map((o) => (
                  <CommandItem key={o.value} value={`${o.label} ${o.hint ?? ''}`} disabled={o.disabled} onSelect={() => toggle(o.value)}>
                    <Check className={cn('size-4', value.includes(o.value) ? 'opacity-100' : 'opacity-0')} aria-hidden />
                    <span className="flex-1 truncate">{o.label}</span>
                    {o.hint && <span className="text-xs text-muted-foreground">{o.hint}</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Pilihan saat ini">
          {value.map((v) => (
            <li key={v}>
              <Badge variant="secondary" className="gap-1 pr-1">
                {label(v)}
                <button
                  type="button"
                  aria-label={`Hapus ${label(v)}`}
                  disabled={disabled}
                  onClick={() => toggle(v)}
                  className="grid size-4 place-items-center rounded-full hover:bg-foreground/15 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
