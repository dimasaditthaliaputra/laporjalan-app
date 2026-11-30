import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import { CircleAlert, History, UserPlus } from 'lucide-react';
import { call, errorMessage } from './api';
import { ListSkeleton } from './skeletons';
import { LoadingButton, PERAN_LABEL, fmtTime } from './ui';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import type { AuditEntry, Notify, Peran, Pengguna, User } from './types';

const PERAN_LIST: Peran[] = ['warga', 'petugas', 'admin'];

interface UsersProps {
  me: User;
  notify: Notify;
}

// Kelola akun dan peran. Semua keputusan akses ada di server; UI hanya menyembunyikan kontrol yang pasti ditolak.
export function AdminUsers({ me, notify }: UsersProps) {
  const [users, setUsers] = useState<Pengguna[] | null>(null);
  const [draft, setDraft] = useState<Record<string, Peran>>({});
  const [saving, setSaving] = useState('');

  const [username, setUsername] = useState('');
  const [nama, setNama] = useState('');
  const [password, setPassword] = useState('');
  const [peran, setPeran] = useState<Peran>('warga');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setUsers(await call<Pengguna[]>('GET', '/api/admin/pengguna')); } catch (ex) { notify(errorMessage(ex), true); }
  }, [notify]);
  useEffect(() => { load(); }, [load]);

  async function simpanPeran(u: Pengguna) {
    const baru = draft[u.id];
    if (!baru || baru === u.peran) return;
    setSaving(u.id);
    try {
      setUsers(await call<Pengguna[]>('PATCH', `/api/admin/pengguna/${u.id}`, { body: { peran: baru } }));
      setDraft(({ [u.id]: _, ...rest }) => rest);
      notify(`Peran ${u.username} diubah menjadi ${PERAN_LABEL[baru]}`);
    } catch (ex) {
      notify(errorMessage(ex), true);
    } finally {
      setSaving('');
    }
  }

  async function buat(e: SyntheticEvent) {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      await call('POST', '/api/admin/pengguna', { body: { username, nama, peran, password } });
      notify(`Akun ${username} dibuat`);
      setUsername(''); setNama(''); setPassword(''); setPeran('warga');
      await load();
    } catch (ex) {
      setError(errorMessage(ex));
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="grid gap-5">
      <div>
        <h2 className="text-lg font-bold">Pengguna dan peran</h2>
        <p className="mt-1 text-sm text-muted-foreground">Perubahan peran berlaku langsung dan tercatat di audit.</p>
      </div>

      {!users ? (
        <ListSkeleton rows={4} />
      ) : (
        <ul className="grid gap-2">
          {users.map((u) => {
            const diri = u.id === me.id;
            const nilai = draft[u.id] ?? u.peran;
            return (
              <li key={u.id} className="rounded-xl border bg-background p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{u.nama}{diri && <span className="text-xs font-normal text-muted-foreground"> (Anda)</span>}</div>
                    <div className="text-xs text-muted-foreground">@{u.username}</div>
                  </div>
                  <Badge variant="outline" className="border-primary/50 font-semibold text-primary">{PERAN_LABEL[u.peran]}</Badge>
                </div>
                {!diri && (
                  <div className="mt-2 flex items-center gap-2">
                    <Label htmlFor={`peran-${u.id}`} className="sr-only">Peran untuk {u.username}</Label>
                    <NativeSelect id={`peran-${u.id}`} className="flex-1" value={nilai} onChange={(e) => setDraft({ ...draft, [u.id]: e.target.value as Peran })}>
                      {PERAN_LIST.map((p) => <NativeSelectOption key={p} value={p}>{PERAN_LABEL[p]}</NativeSelectOption>)}
                    </NativeSelect>
                    <LoadingButton type="button" size="sm" loading={saving === u.id} disabled={nilai === u.peran || !!saving} onClick={() => simpanPeran(u)}>
                      Simpan
                    </LoadingButton>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Card className="gap-4 py-4">
        <CardHeader className="px-4">
          <CardTitle className="flex items-center gap-2 text-base"><UserPlus className="size-4" aria-hidden />Buat akun baru</CardTitle>
        </CardHeader>
        <CardContent className="px-4">
          <form onSubmit={buat} autoComplete="off" className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="nu-username">Username</Label>
              <Input id="nu-username" required maxLength={32} placeholder="huruf kecil, angka, _" value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="nu-nama">Nama</Label>
              <Input id="nu-nama" required maxLength={60} value={nama} onChange={(e) => setNama(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="nu-password">Password sementara</Label>
              <Input id="nu-password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" placeholder="minimal 8 karakter" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="nu-peran">Peran</Label>
              <NativeSelect id="nu-peran" className="w-full" value={peran} onChange={(e) => setPeran(e.target.value as Peran)}>
                {PERAN_LIST.map((p) => <NativeSelectOption key={p} value={p}>{PERAN_LABEL[p]}</NativeSelectOption>)}
              </NativeSelect>
            </div>
            {error && (
              <Alert variant="destructive" role="alert">
                <CircleAlert aria-hidden />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <LoadingButton type="submit" loading={creating}>Buat akun</LoadingButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

const AKSI_LABEL: Record<string, string> = { 'pengguna.dibuat': 'Akun dibuat', 'peran.diubah': 'Peran diubah' };

export function AdminAudit({ notify }: { notify: Notify }) {
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  useEffect(() => {
    call<AuditEntry[]>('GET', '/api/admin/audit').then(setRows).catch((ex) => notify(errorMessage(ex), true));
  }, [notify]);

  return (
    <div>
      <h2 className="text-lg font-bold">Jejak audit</h2>
      <p className="mt-1 text-sm text-muted-foreground">Tindakan administrasi. Catatan ini tidak dapat diubah atau dihapus.</p>
      {!rows ? (
        <ListSkeleton rows={4} />
      ) : rows.length === 0 ? (
        <div className="mt-6 grid place-items-center gap-2 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          <History className="size-8" aria-hidden />
          Belum ada tindakan administrasi.
        </div>
      ) : (
        <ol className="mt-3 grid gap-3 border-l-2 pl-4">
          {rows.map((a) => (
            <li key={a.id} className="relative before:absolute before:top-1.5 before:-left-[1.4rem] before:size-2.5 before:rounded-full before:bg-primary">
              <div className="text-xs text-muted-foreground">{fmtTime(a.waktu)} · {a.aktor_nama}</div>
              <div className="font-semibold">{AKSI_LABEL[a.aksi] ?? a.aksi}{a.sasaran_username && ` · @${a.sasaran_username}`}</div>
              {a.detail && <p className="break-words text-sm">{a.detail}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
