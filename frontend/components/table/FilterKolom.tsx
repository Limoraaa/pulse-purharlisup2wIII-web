"use client";
// Judul kolom tabel + tombol filter (mirip filter di Excel). Isi pilihannya diambil dari data
// yang sedang tampil (hasil pencarian), jadi pengguna bisa mempersempit, mis. "kawat las"
// hanya merk NIKKO STEEL atau tipe SMAW.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Overlay, Popover, Form, Button } from "react-bootstrap";
import { IconChevronDown, IconFilterFilled } from "@tabler/icons-react";

export interface OpsiFilter {
  nilai: string;
  jumlah: number;
}

interface Props {
  label: string;
  opsi: OpsiFilter[];
  // null = semua nilai ditampilkan (filter tidak aktif)
  terpilih: string[] | null;
  onChange: (terpilih: string[] | null) => void;
}

const FilterKolom = ({ label, opsi, terpilih, onChange }: Props) => {
  const [buka, setBuka] = useState(false);
  const [cari, setCari] = useState("");
  // Pilihan sementara; baru dipakai tabel setelah klik "Terapkan" (seperti filter di Excel)
  const [draf, setDraf] = useState<string[] | null>(terpilih);
  const tombolRef = useRef<HTMLButtonElement>(null);
  const aktif = terpilih !== null;

  const opsiTampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return q ? opsi.filter((o) => o.nilai.toLowerCase().includes(q)) : opsi;
  }, [opsi, cari]);

  const dipilih = (nilai: string) => draf === null || draf.includes(nilai);

  const toggle = (nilai: string) => {
    const sekarang = draf ?? opsi.map((o) => o.nilai);
    const baru = sekarang.includes(nilai) ? sekarang.filter((v) => v !== nilai) : [...sekarang, nilai];
    // Semua dicentang lagi = filter tidak aktif
    setDraf(baru.length === opsi.length ? null : baru);
  };

  const semuaDicentang = draf === null;
  const kosong = draf !== null && draf.length === 0;

  const bukaTutup = () => {
    if (!buka) {
      setDraf(terpilih);
      setCari("");
    }
    setBuka((v) => !v);
  };

  const terapkan = () => {
    onChange(draf);
    setBuka(false);
  };

  return (
    <span className="d-inline-flex align-items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {label}
      <button
        ref={tombolRef}
        type="button"
        className={`btn btn-sm p-0 border-0 lh-1 ${aktif ? "text-primary" : "text-secondary"}`}
        aria-label={`Filter ${label}`}
        title={aktif ? `Filter ${label} aktif` : `Filter ${label}`}
        onClick={bukaTutup}
      >
        {aktif ? <IconFilterFilled size={14} /> : <IconChevronDown size={16} />}
      </button>

      <Overlay target={tombolRef.current} show={buka} placement="bottom-start" rootClose onHide={() => setBuka(false)}>
        <Popover id={`filter-${label}`} style={{ minWidth: 240, maxWidth: 320 }}>
          <Popover.Body className="p-2" style={{ textTransform: "none", letterSpacing: "normal", fontWeight: 400 }}>
            <div className="small fw-semibold mb-2">Tampilkan {label.toLowerCase()}:</div>
            {opsi.length > 8 && (
              <Form.Control
                size="sm"
                className="mb-2"
                placeholder={`Cari ${label.toLowerCase()}...`}
                value={cari}
                onChange={(e) => setCari(e.target.value)}
              />
            )}
            <Form.Check
              type="checkbox"
              id={`filter-${label}-semua`}
              label={<span className="fw-semibold">Pilih semua</span>}
              checked={semuaDicentang}
              onChange={() => setDraf(semuaDicentang ? [] : null)}
              className="mb-1"
            />
            <div style={{ maxHeight: 240, overflowY: "auto" }}>
              {opsiTampil.map((o) => (
                <Form.Check
                  key={o.nilai}
                  type="checkbox"
                  id={`filter-${label}-${o.nilai}`}
                  checked={dipilih(o.nilai)}
                  onChange={() => toggle(o.nilai)}
                  label={
                    <span className="d-flex justify-content-between gap-3 w-100">
                      <span>{o.nilai}</span>
                      <span className="text-secondary">{o.jumlah}</span>
                    </span>
                  }
                />
              ))}
              {opsiTampil.length === 0 && <div className="small text-secondary">Tidak ada yang cocok.</div>}
            </div>
            {kosong && <div className="small text-danger mt-1">Pilih minimal satu.</div>}
            <div className="d-flex justify-content-end align-items-center gap-2 mt-2 pt-2 border-top">
              {aktif && (
                <Button
                  size="sm"
                  variant="link"
                  className="p-0 me-auto text-decoration-none"
                  onClick={() => {
                    onChange(null);
                    setBuka(false);
                  }}
                >
                  Hapus filter
                </Button>
              )}
              <Button size="sm" variant="outline-secondary" onClick={() => setBuka(false)}>
                Batal
              </Button>
              <Button size="sm" variant="primary" disabled={kosong} onClick={terapkan}>
                Terapkan
              </Button>
            </div>
          </Popover.Body>
        </Popover>
      </Overlay>
    </span>
  );
};

export default FilterKolom;

// ======================================================================
// Pemakaian di halaman: useFilterKolom + FilterKolomContext + HeaderFilter
// ======================================================================

// Nilai kolom untuk filter: kosong ditampilkan sebagai "(Kosong)"
export const nilaiFilter = (v: string | number | null | undefined) => String(v ?? "").trim() || "(Kosong)";

const hitungOpsi = <T,>(items: T[], ambil: (item: T) => string | number | null | undefined): OpsiFilter[] => {
  const hitung = new Map<string, number>();
  items.forEach((item) => {
    const n = nilaiFilter(ambil(item));
    hitung.set(n, (hitung.get(n) ?? 0) + 1);
  });
  return [...hitung.entries()]
    .map(([nilai, jumlah]) => ({ nilai, jumlah }))
    .sort((a, b) => a.nilai.localeCompare(b.nilai, "id", { numeric: true }));
};

export interface FilterKolomState {
  opsi: Record<string, OpsiFilter[]>;
  terpilih: Record<string, string[] | null>;
  ubah: (kolom: string, terpilih: string[] | null) => void;
}

// Data filter dibagikan lewat context, supaya judul kolom tidak dibuat ulang
// (dan popover filternya tidak tertutup) setiap kali pilihan filter berubah.
export const FilterKolomContext = createContext<FilterKolomState | null>(null);

export const HeaderFilter = ({ kolom, label }: { kolom: string; label: string }) => {
  const f = useContext(FilterKolomContext);
  if (!f) return <>{label}</>;
  return (
    <FilterKolom label={label} opsi={f.opsi[kolom] ?? []} terpilih={f.terpilih[kolom] ?? null} onChange={(t) => f.ubah(kolom, t)} />
  );
};

/**
 * Filter per kolom (seperti filter di Excel) untuk daftar hasil pencarian.
 * - kolom: { namaKolom: (item) => nilai }
 * - resetKey: bila berubah (mis. kata kunci pencarian), semua filter dikosongkan
 * Pilihan tiap kolom dihitung dari data yang lolos filter kolom LAIN.
 */
export function useFilterKolom<T>(
  items: T[],
  kolom: Record<string, (item: T) => string | number | null | undefined>,
  resetKey: unknown
) {
  const nama = Object.keys(kolom);
  const [terpilih, setTerpilih] = useState<Record<string, string[] | null>>({});

  useEffect(() => {
    setTerpilih({});
  }, [resetKey]);

  const lolos = (item: T, kecuali?: string) =>
    nama.every((k) => k === kecuali || !terpilih[k] || terpilih[k]!.includes(nilaiFilter(kolom[k](item))));

  const hasil = useMemo(
    () => (Object.values(terpilih).some(Boolean) ? items.filter((i) => lolos(i)) : items),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, terpilih]
  );

  const state = useMemo<FilterKolomState>(
    () => ({
      opsi: Object.fromEntries(nama.map((k) => [k, hitungOpsi(items.filter((i) => lolos(i, k)), kolom[k])])),
      terpilih,
      ubah: (k, t) => setTerpilih((prev) => ({ ...prev, [k]: t })),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, terpilih]
  );

  return { hasil, state, adaFilter: Object.values(terpilih).some(Boolean), hapusSemua: () => setTerpilih({}) };
}
