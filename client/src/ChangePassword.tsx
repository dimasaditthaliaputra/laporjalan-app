import { useState, type SyntheticEvent } from 'react';
import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import { call, errorMessage } from './api';
import { LoadingButton } from './ui';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface Props {
  open: boolean;
  /** Wajib: akun baru atau hasil reset. Dialog tidak bisa ditutup sampai password diganti. */
  forced?: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}

export default function ChangePassword({ open, forced = false, onOpenChange, onDone }: Props) {
  const [lama, setLama] = useState('');
  const [baru, setBaru] = useState('');
  const [ulang, setUlang] = useState('');
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setError('');
    // Pemeriksaan ramah di browser; aturan sebenarnya ditegakkan server.
    if (baru.length < 8) return setError('Password baru minimal 8 karakter');
    if (baru !== ulang) return setError('Konfirmasi password baru tidak sama');
    if (baru === lama) return setError('Password baru harus berbeda dari password lama');
    setBusy(true);
    try {
      await call('POST', '/api/me/password', { body: { lama, baru } });
      setLama(''); setBaru(''); setUlang('');
      onDone();
    } catch (ex) {
      setError(errorMessage(ex));
    } finally {
      setBusy(false);
    }
  }

  const type = reveal ? 'text' : 'password';
  const block = forced ? (e: Event) => e.preventDefault() : undefined;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!forced || o) onOpenChange(o); }}>
      <DialogContent showCloseButton={!forced} onEscapeKeyDown={block} onPointerDownOutside={block} onInteractOutside={block}>
        <DialogHeader>
          <DialogTitle>{forced ? 'Ganti password sementara' : 'Ganti password'}</DialogTitle>
          <DialogDescription>
            {forced ? 'Demi keamanan, Anda harus mengganti password sementara sebelum memakai aplikasi.' : 'Sesi di perangkat lain akan dikeluarkan setelah password diganti.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3" autoComplete="off">
          <div className="grid gap-1.5">
            <Label htmlFor="pw-lama">{forced ? 'Password sementara' : 'Password lama'}</Label>
            <Input id="pw-lama" type={type} required autoComplete="current-password" maxLength={200} value={lama} onChange={(e) => setLama(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pw-baru">Password baru</Label>
            <Input id="pw-baru" type={type} required minLength={8} maxLength={72} autoComplete="new-password" placeholder="minimal 8 karakter" value={baru} onChange={(e) => setBaru(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pw-ulang">Ulangi password baru</Label>
            <Input id="pw-ulang" type={type} required autoComplete="new-password" maxLength={72} value={ulang} onChange={(e) => setUlang(e.target.value)} />
          </div>
          <button type="button" aria-pressed={reveal} onClick={() => setReveal((v) => !v)} className="flex items-center gap-2 justify-self-start text-sm text-muted-foreground hover:text-foreground">
            {reveal ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            {reveal ? 'Sembunyikan password' : 'Tampilkan password'}
          </button>
          {error && (
            <Alert variant="destructive" role="alert">
              <CircleAlert aria-hidden />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            {!forced && <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>Batal</Button>}
            <LoadingButton type="submit" loading={busy}>Simpan password</LoadingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
