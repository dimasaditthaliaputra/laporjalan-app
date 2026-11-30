import { useState, type ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LoadingButton } from '../ui';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  /** Bila diisi, pengguna harus mengetik teks ini persis sebelum tombol konfirmasi aktif (tindakan tak dapat dibalik). */
  requireText?: string;
  onConfirm: () => Promise<void>;
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel, destructive, requireText, onConfirm }: Props) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = !requireText || typed === requireText;

  async function go() {
    setBusy(true);
    try { await onConfirm(); onOpenChange(false); setTyped(''); } finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) { onOpenChange(o); if (!o) setTyped(''); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription asChild><div>{description}</div></DialogDescription>
        </DialogHeader>
        {requireText && (
          <div className="grid gap-2">
            <Label htmlFor="konfirmasi-teks">Ketik <span className="font-mono font-semibold">{requireText}</span> untuk melanjutkan</Label>
            <Input id="konfirmasi-teks" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>Batal</Button>
          <LoadingButton type="button" variant={destructive ? 'destructive' : 'default'} loading={busy} disabled={!ok} onClick={go}>{confirmLabel}</LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
