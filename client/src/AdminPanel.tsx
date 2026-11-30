import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import { CircleAlert, Copy, History, KeyRound, ShieldOff, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { call, errorMessage } from './api';
import { ListSkeleton } from './skeletons';
import { LoadingButton, PERAN_LABEL, fmtTime, kelurahanOptions } from './ui';
import { Combobox, MultiCombobox } from '@/components/combobox';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import type { AuditEntry, Config, Notify, Peran, Pengguna, User } from './types';

const PERAN_LIST: Peran[] = ['warga', 'petugas', 'admin'];
const PERAN_OPTIONS = PERAN_LIST.map((p) => ({ value: p, label: PERAN_LABEL[p] }));
const sama = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

type Dialogs = { jenis: 'nonaktif' | 'hapus' | 'reset'; u: Pengguna } | null;

interface UsersProps {
  me: User;
  config: Config;
  notify: Notify;
}

// Kelola akun: peran, wilayah tugas petugas, nonaktif/aktif, reset password, hapus (anonimisasi).
// Semua keputusan akses ada di server; UI hanya menyembunyikan kontrol yang pasti ditolak.
export function AdminUsers({ me, config, notify }: UsersProps) {
  const [users, setUsers] = useState<Pengguna[] | null>(null);
  const [draftPeran, setDraftPeran] = useState<Record<string, Peran>>({});
  const [draftWilayah, setDraftWilayah] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState('');
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [hasilReset, setHasilReset] = useState<{ username: string; password: string } | null>(null);

  const [username, setUsername] = useState('');
  const [nama, setNama] = useState('');
  const [password, setPassword] = useState('');
  const [peran, setPeran] = useState<Peran>('warga');
  const [wilayah, setWilayah] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const kelOpsi = kelurahanOptions(config.kelurahan);

  const load = useCallback(async () => {
    try { setUsers(await call<Pengguna[]>('GET', '/api/admin/pengguna')); } catch (ex) { notify(errorMessage(ex), true); }
  }, [notify]);
  useEffect(() => { load(); }, [load]);

  // Satu pembungkus untuk semua aksi: penanda sibuk per akun + pesan hasil dari server.
  async function jalankan(kunci: string, fn: () => Promise<Pengguna[] | void>, sukses: string) {
    setSaving(kunci);
    try {
      const hasil = await fn();
      if (hasil) setUsers(hasil);
      notify(sukses);
    } catch (ex) {
      notify(errorMessage(ex), true);
      throw ex;
    } finally {
      setSaving('');
    }
  }

  const simpanPeran = (u: Pengguna) => {
    const baru = draftPeran[u.id];
    if (!baru || baru === u.peran) return;
    return jalankan(`peran-${u.id}`, async () => {
      const hasil = await call<Pengguna[]>('PATCH', `/api/admin/pengguna/${u.id}`, { body: { peran: baru } });
      setDraftPeran(({ [u.id]: _, ...rest }) => rest);
      setDraftWilayah(({ [u.id]: _, ...rest }) => rest);
      return hasil;
    }, `Peran ${u.username} diubah menjadi ${PERAN_LABEL[baru]}`).catch(() => {});
  };

  const simpanWilayah = (u: Pengguna) =>
    jalankan(`wil-${u.id}`, async () => {
      const hasil = await call<Pengguna[]>('PUT', `/api/admin/pengguna/${u.id}/wilayah`, { body: { kelurahan: draftWilayah[u.id] ?? u.wilayah } });
      setDraftWilayah(({ [u.id]: _, ...rest }) => rest);
      return hasil;
    }, `Wilayah ${u.username} disimpan`).catch(() => {});

  const ubahAktif = (u: Pengguna, aktif: boolean) =>
    jalankan(`aktif-${u.id}`, () => call<Pengguna[]>('POST', `/api/admin/pengguna/${u.id}/aktif`, { body: { aktif } }),
      aktif ? `${u.username} diaktifkan` : `${u.username} dinonaktifkan`);

  async function buat(e: SyntheticEvent) {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      await call('POST', '/api/admin/pengguna', { body: { username, nama, peran, password, ...(peran === 'petugas' ? { wilayah } : {}) } });
      notify(`Akun ${username} dibuat. Pengguna wajib mengganti password saat login pertama.`);
      setUsername(''); setNama(''); setPassword(''); setPeran('warga'); setWilayah([]);
      await load();
    } catch (ex) {
      setError(errorMessage(ex));
    } finally {
      setCreating(false);
    }
  }

  async function salin(teks: string) {
    try { await navigator.clipboard.writeText(teks); notify('Password disalin'); } catch { notify('Tidak dapat menyalin otomatis. Salin secara manual.', true); }
  }

  return (
    <div className="grid gap-5">
      <div>
        <h2 className="text-lg font-bold">Pengguna dan peran</h2>
        <p className="mt-1 text-sm text-muted-foreground">Semua perubahan berlaku langsung dan tercatat di audit.</p>
      </div>

      {!users ? (
        <ListSkeleton rows={4} />
      ) : (
        <ul className="grid gap-2">
          {users.map((u) => {
            const diri = u.id === me.id;
            const nilaiPeran = draftPeran[u.id] ?? u.peran;
            const nilaiWilayah = draftWilayah[u.id] ?? u.wilayah;
            return (
              <li key={u.id} className={cn('rounded-xl border bg-background p-3', !u.aktif && 'border-dashed opacity-75')}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{u.nama}{diri && <span className="text-xs font-normal text-muted-foreground"> (Anda)</span>}</div>
                    <div className="text-xs text-muted-foreground">@{u.username}</div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1">
                    <Badge variant="outline" className="border-primary/50 font-semibold text-primary">{PERAN_LABEL[u.peran]}</Badge>
                    {!u.aktif && <Badge variant="outline" className="border-destructive/60 text-destructive">Nonaktif</Badge>}
                    {u.harus_ganti_password && <Badge variant="secondary">Wajib ganti password</Badge>}
                  </div>
                </div>

                {!diri && (
                  <div className="mt-3 grid gap-3">
                    <div className="flex items-center gap-2">
                      <Label htmlFor={`peran-${u.id}`} className="sr-only">Peran untuk {u.username}</Label>
                      <Combobox id={`peran-${u.id}`} className="flex-1" value={nilaiPeran} onChange={(v) => setDraftPeran({ ...draftPeran, [u.id]: v as Peran })} options={PERAN_OPTIONS} searchPlaceholder="Cari peran…" />
                      <LoadingButton type="button" size="sm" loading={saving === `peran-${u.id}`} disabled={nilaiPeran === u.peran || !!saving} onClick={() => simpanPeran(u)}>
                        Simpan
                      </LoadingButton>
                    </div>

                    {nilaiPeran === 'petugas' && (
                      <div className="grid gap-2">
                        <Label htmlFor={`wil-${u.id}`} className="text-xs">Wilayah tugas</Label>
                        <MultiCombobox id={`wil-${u.id}`} value={nilaiWilayah} onChange={(v) => setDraftWilayah({ ...draftWilayah, [u.id]: v })} options={kelOpsi} placeholder="Pilih kelurahan…" searchPlaceholder="Cari kelurahan atau kecamatan…" />
                        {nilaiWilayah.length === 0 && <p className="text-xs text-muted-foreground">Tanpa wilayah, petugas tidak dapat mengerjakan laporan apa pun.</p>}
                        <LoadingButton type="button" size="sm" variant="outline" className="justify-self-start" loading={saving === `wil-${u.id}`} disabled={sama(nilaiWilayah, u.wilayah) || !!saving} onClick={() => simpanWilayah(u)}>
                          Simpan wilayah
                        </LoadingButton>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 border-t pt-3">
                      {u.aktif ? (
                        <Button type="button" size="sm" variant="outline" disabled={!!saving} onClick={() => setDialog({ jenis: 'nonaktif', u })}>
                          <ShieldOff aria-hidden />Nonaktifkan
                        </Button>
                      ) : (
                        <LoadingButton type="button" size="sm" variant="outline" loading={saving === `aktif-${u.id}`} disabled={!!saving} onClick={() => ubahAktif(u, true).catch(() => {})}>
                          <ShieldCheck aria-hidden />Aktifkan
                        </LoadingButton>
                      )}
                      <Button type="button" size="sm" variant="outline" disabled={!!saving} onClick={() => setDialog({ jenis: 'reset', u })}>
                        <KeyRound aria-hidden />Reset password
                      </Button>
                      <Button type="button" size="sm" variant="outline" className="text-destructive hover:text-destructive" disabled={!!saving} onClick={() => setDialog({ jenis: 'hapus', u })}>
                        <Trash2 aria-hidden />Hapus
                      </Button>
                    </div>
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
              <p className="text-xs text-muted-foreground">Pengguna wajib menggantinya saat login pertama.</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="nu-peran">Peran</Label>
              <Combobox id="nu-peran" value={peran} onChange={(v) => { setPeran(v as Peran); if (v !== 'petugas') setWilayah([]); }} options={PERAN_OPTIONS} searchPlaceholder="Cari peran…" />
            </div>
            {peran === 'petugas' && (
              <div className="grid gap-1.5">
                <Label htmlFor="nu-wilayah">Wilayah tugas</Label>
                <MultiCombobox id="nu-wilayah" value={wilayah} onChange={setWilayah} options={kelOpsi} placeholder="Pilih kelurahan…" searchPlaceholder="Cari kelurahan atau kecamatan…" />
              </div>
            )}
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

      {dialog?.jenis === 'nonaktif' && (
        <ConfirmDialog
          open
          onOpenChange={(o) => { if (!o) setDialog(null); }}
          title={`Nonaktifkan ${dialog.u.nama}?`}
          description={<p>Akun <b>@{dialog.u.username}</b> tidak akan bisa login dan semua sesinya langsung berakhir. Anda dapat mengaktifkannya lagi kapan saja.</p>}
          confirmLabel="Nonaktifkan"
          destructive
          onConfirm={() => ubahAktif(dialog.u, false).then(() => undefined)}
        />
      )}
      {dialog?.jenis === 'hapus' && (
        <ConfirmDialog
          open
          onOpenChange={(o) => { if (!o) setDialog(null); }}
          title={`Hapus akun ${dialog.u.nama}?`}
          description={<p>Akun <b>@{dialog.u.username}</b> akan <b>dianonimkan</b>: nama dan username diganti, password dihapus, dan akun tidak bisa dipakai lagi. Laporan, foto, dan log yang pernah dibuatnya tetap ada (tampil sebagai "Akun dihapus"). Tindakan ini <b>tidak dapat dibatalkan</b>.</p>}
          confirmLabel="Hapus akun"
          destructive
          requireText={dialog.u.username}
          onConfirm={() => jalankan(`hapus-${dialog.u.id}`, () => call<Pengguna[]>('DELETE', `/api/admin/pengguna/${dialog.u.id}`), `Akun ${dialog.u.username} dihapus`)}
        />
      )}
      {dialog?.jenis === 'reset' && (
        <ConfirmDialog
          open
          onOpenChange={(o) => { if (!o) setDialog(null); }}
          title={`Reset password ${dialog.u.nama}?`}
          description={<p>Password lama langsung tidak berlaku dan semua sesi <b>@{dialog.u.username}</b> berakhir. Sistem membuat password sementara yang hanya ditampilkan <b>sekali</b>; pengguna wajib menggantinya saat login.</p>}
          confirmLabel="Reset password"
          onConfirm={async () => {
            const hasil = await call<{ password: string }>('POST', `/api/admin/pengguna/${dialog.u.id}/reset-password`, { body: {} });
            setHasilReset({ username: dialog.u.username, password: hasil.password });
            await load();
          }}
        />
      )}

      <Dialog open={!!hasilReset} onOpenChange={(o) => { if (!o) setHasilReset(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Password sementara untuk @{hasilReset?.username}</DialogTitle>
            <DialogDescription>Salin dan sampaikan kepada pengguna lewat jalur yang aman. Password ini tidak dapat ditampilkan lagi setelah dialog ditutup.</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <code aria-label="Password sementara" className="flex-1 rounded-lg border bg-muted px-4 py-3 text-center font-mono text-xl tracking-wider select-all">{hasilReset?.password}</code>
            <Button type="button" variant="outline" size="icon" aria-label="Salin password" onClick={() => hasilReset && salin(hasilReset.password)}><Copy /></Button>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => setHasilReset(null)}>Selesai</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const AKSI_LABEL: Record<string, string> = {
  'pengguna.dibuat': 'Akun dibuat',
  'pengguna.dinonaktifkan': 'Akun dinonaktifkan',
  'pengguna.diaktifkan': 'Akun diaktifkan',
  'pengguna.dihapus': 'Akun dihapus',
  'peran.diubah': 'Peran diubah',
  'wilayah.diatur': 'Wilayah tugas diatur',
  'password.direset': 'Password direset admin',
  'password.diganti': 'Password diganti',
};

export function AdminAudit({ notify }: { notify: Notify }) {
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  useEffect(() => {
    call<AuditEntry[]>('GET', '/api/admin/audit').then(setRows).catch((ex) => notify(errorMessage(ex), true));
  }, [notify]);

  return (
    <div>
      <h2 className="text-lg font-bold">Jejak audit</h2>
      <p className="mt-1 text-sm text-muted-foreground">Tindakan administrasi dan keamanan akun. Catatan ini tidak dapat diubah atau dihapus.</p>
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
            <li key={a.id} className="relative before:absolute before:top-1.5 before:left-[-1.4rem] before:size-2.5 before:rounded-full before:bg-primary">
              <div className="text-xs text-muted-foreground">{fmtTime(a.waktu)} · {a.aktor_nama}</div>
              <div className="font-semibold">{AKSI_LABEL[a.aksi] ?? a.aksi}{a.sasaran_username && ` · @${a.sasaran_username}`}</div>
              {a.detail && <p className="wrap-break-word text-sm">{a.detail}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
