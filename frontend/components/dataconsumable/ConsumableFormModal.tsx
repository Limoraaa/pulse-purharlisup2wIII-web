"use client";
import { useEffect, useRef, useState } from "react";
import { Modal, Form, Row, Col, Button, Alert, InputGroup } from "react-bootstrap";

import { ConsumableFormValues, ConsumableItemType } from "types/DataConsumableTypes";

const emptyForm: ConsumableFormValues = {
  kode_barang: "",
  nama: "",
  merk: "",
  tipe: "",
  er_e: "",
  ukuran: "",
  satuan: "",
  lokasi_penyimpanan: "",
  stok_tersedia: 0,
};

// Cari kode berikutnya berdasarkan pola "PREFIX-angka" yang paling sering dipakai,
// contoh: dari [T-001, T-002, ..., T-029] -> saran berikutnya "T-030"
function suggestNextCode(existingCodes: string[]): string {
  const regex = /^([A-Za-z]+)-(\d+)$/;
  const countByPrefix: Record<string, number> = {};
  const maxByPrefix: Record<string, { num: number; width: number }> = {};

  existingCodes.forEach((code) => {
    const match = code.match(regex);
    if (!match) return;
    const [, prefix, digits] = match;
    const num = parseInt(digits, 10);

    countByPrefix[prefix] = (countByPrefix[prefix] || 0) + 1;

    if (!maxByPrefix[prefix] || num > maxByPrefix[prefix].num) {
      maxByPrefix[prefix] = { num, width: digits.length };
    }
  });

  const topPrefix = Object.keys(countByPrefix).sort(
    (a, b) => countByPrefix[b] - countByPrefix[a]
  )[0];

  if (!topPrefix) return "";

  const { num, width } = maxByPrefix[topPrefix];
  const nextNum = num + 1;
  return `${topPrefix}-${String(nextNum).padStart(width, "0")}`;
}

interface ConsumableFormModalProps {
  show: boolean;
  onClose: () => void;
  onSubmit: (values: ConsumableFormValues) => void;
  initialData?: ConsumableItemType | null;
  error?: string | null;
  existingCodes?: string[];
  // Daftar pilihan satuan (bawaan + yang pernah dipakai/ditambahkan pengguna)
  daftarSatuan?: string[];
  // Simpan satuan baru ke server; mengembalikan nama satuan yang dipakai
  onTambahSatuan?: (satuan: string) => Promise<string> | string | void;
  // Hapus satuan dari daftar; melempar error (dengan pesan) bila ditolak server
  onHapusSatuan?: (satuan: string) => Promise<void>;
}

const SATUAN_BARU = "__tambah_satuan__";

const ConsumableToolFormModal = ({
  show,
  onClose,
  onSubmit,
  initialData,
  error = null,
  existingCodes = [],
  daftarSatuan = ["Pcs", "Kg", "Meter"],
  onTambahSatuan,
  onHapusSatuan,
}: ConsumableFormModalProps) => {
  const [form, setForm] = useState<ConsumableFormValues>(emptyForm);
  // Isian "tambah satuan baru" (null = sedang tidak menambah)
  const [satuanBaru, setSatuanBaru] = useState<string | null>(null);
  const [errorSatuan, setErrorSatuan] = useState<string | null>(null);
  const [prosesSatuan, setProsesSatuan] = useState(false);
  // Panel "Kelola satuan" (hapus satuan) dan satuan yang sedang dikonfirmasi untuk dihapus
  const [kelolaSatuan, setKelolaSatuan] = useState(false);
  const [konfirmasiHapus, setKonfirmasiHapus] = useState<string | null>(null);
  const [infoSatuan, setInfoSatuan] = useState<{ jenis: "sukses" | "gagal"; pesan: string } | null>(null);
  const isEditMode = Boolean(initialData);

  const wasShown = useRef(false);

useEffect(() => {
    if (show && !wasShown.current) {
      // modal baru saja DIBUKA (transisi dari tertutup ke terbuka) -> reset form
      setSatuanBaru(null);
      setErrorSatuan(null);
      setKelolaSatuan(false);
      setKonfirmasiHapus(null);
      setInfoSatuan(null);
      if (initialData) {
        setForm({ ...initialData, stok_tersedia: initialData.stok_awal_asli });
      } else {
        setForm({ ...emptyForm, kode_barang: suggestNextCode(existingCodes) });
      }
    }
    wasShown.current = show;
  }, [show, initialData, existingCodes]);

  const handleChange = (
  field: keyof ConsumableFormValues,
    value: string | number
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  // Pilihan satuan; satuan milik data yang sedang diedit selalu ikut tampil
  const pilihanSatuan =
    form.satuan && !daftarSatuan.some((s) => s.toLowerCase() === form.satuan.toLowerCase())
      ? [...daftarSatuan, form.satuan]
      : daftarSatuan;

  const simpanSatuanBaru = async () => {
    const nilai = (satuanBaru ?? "").trim().replace(/\s+/g, " ");
    if (!nilai) {
      setErrorSatuan("Nama satuan wajib diisi.");
      return;
    }
    if (nilai.length > 30) {
      setErrorSatuan("Nama satuan maksimal 30 karakter.");
      return;
    }
    // Sudah ada (huruf besar/kecil diabaikan) -> pakai yang sudah ada
    const sudahAda = pilihanSatuan.find((s) => s.toLowerCase() === nilai.toLowerCase());
    let dipakai = sudahAda ?? nilai;
    if (!sudahAda && onTambahSatuan) {
      setProsesSatuan(true);
      try {
        dipakai = (await onTambahSatuan(nilai)) || nilai;
      } catch (err) {
        setErrorSatuan(err instanceof Error ? err.message : "Gagal menambah satuan.");
        return;
      } finally {
        setProsesSatuan(false);
      }
    }
    handleChange("satuan", dipakai);
    setSatuanBaru(null);
    setErrorSatuan(null);
  };

  const hapusSatuanDipilih = async (nama: string) => {
    if (!onHapusSatuan) return;
    setProsesSatuan(true);
    setInfoSatuan(null);
    try {
      await onHapusSatuan(nama);
      if (form.satuan.toLowerCase() === nama.toLowerCase()) handleChange("satuan", "");
      setInfoSatuan({ jenis: "sukses", pesan: `Satuan "${nama}" dihapus.` });
    } catch (err) {
      setInfoSatuan({ jenis: "gagal", pesan: err instanceof Error ? err.message : "Gagal menghapus satuan." });
    } finally {
      setProsesSatuan(false);
      setKonfirmasiHapus(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(form);
  };

  return (
    <Modal show={show} onHide={onClose} centered size="lg">
      <Form onSubmit={handleSubmit}>
        <Modal.Header closeButton>
          <Modal.Title as="h5">
            {isEditMode ? "Edit Data Consumable" : "Tambah Data Consumable"}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {error && <Alert variant="danger">{error}</Alert>}

          <Row className="g-3">
            <Col md={6}>
              <Form.Label>Kode Barang <span className="text-danger">*</span></Form.Label>
              <Form.Control
                required
                placeholder="Contoh: CS-001"
                value={form.kode_barang}
                onChange={(e) => handleChange("kode_barang", e.target.value)}
              />
              {!isEditMode && (
                <Form.Text className="text-secondary">
                  Saran otomatis berdasarkan kode terakhir, boleh diubah manual.
                </Form.Text>
              )}
            </Col>
            <Col md={6}>
              <Form.Label>Nama Barang <span className="text-danger">*</span></Form.Label>
              <Form.Control
                required
                placeholder="Contoh: Baut M8"
                value={form.nama}
                onChange={(e) => handleChange("nama", e.target.value)}
              />
            </Col>
            <Col md={4}>
              <Form.Label>Merk</Form.Label>
              <Form.Control
                value={form.merk}
                onChange={(e) => handleChange("merk", e.target.value)}
              />
            </Col>
            <Col md={4}>
              <Form.Label>Tipe</Form.Label>
              <Form.Control
                value={form.tipe}
                onChange={(e) => handleChange("tipe", e.target.value)}
              />
            </Col>
            <Col md={4}>
              <Form.Label>ER / E</Form.Label>
              <Form.Control
                value={form.er_e}
                onChange={(e) => handleChange("er_e", e.target.value)}
              />
            </Col>
            <Col md={4}>
              <Form.Label>Ukuran</Form.Label>
              <Form.Control
                value={form.ukuran}
                onChange={(e) => handleChange("ukuran", e.target.value)}
              />
            </Col>
            <Col md={4}>
              <Form.Label>Satuan</Form.Label>
              {satuanBaru === null ? (
                <>
                <Form.Select
                  value={form.satuan}
                  onChange={(e) => {
                    if (e.target.value === SATUAN_BARU) {
                      setSatuanBaru("");
                      setErrorSatuan(null);
                    } else {
                      handleChange("satuan", e.target.value);
                    }
                  }}
                >
                  <option value="">Pilih satuan</option>
                  {pilihanSatuan.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                  <option value={SATUAN_BARU}>+ Tambah satuan baru...</option>
                </Form.Select>
                {onHapusSatuan && (
                  <Button
                    variant="link"
                    size="sm"
                    className="p-0 mt-1 text-decoration-none small"
                    onClick={() => {
                      setKelolaSatuan((v) => !v);
                      setKonfirmasiHapus(null);
                      setInfoSatuan(null);
                    }}
                  >
                    {kelolaSatuan ? "Tutup kelola satuan" : "Kelola / hapus satuan"}
                  </Button>
                )}
                </>
              ) : (
                <>
                  <InputGroup>
                    <Form.Control
                      autoFocus
                      placeholder="Mis. Roll, Liter, Box"
                      value={satuanBaru}
                      isInvalid={!!errorSatuan}
                      onChange={(e) => setSatuanBaru(e.target.value)}
                      onKeyDown={(e) => {
                        // Enter = simpan satuan, bukan simpan seluruh form
                        if (e.key === "Enter") {
                          e.preventDefault();
                          simpanSatuanBaru();
                        } else if (e.key === "Escape") {
                          e.stopPropagation();
                          setSatuanBaru(null);
                        }
                      }}
                    />
                    <Button variant="primary" onClick={simpanSatuanBaru} disabled={prosesSatuan}>Tambah</Button>
                    <Button variant="outline-secondary" onClick={() => { setSatuanBaru(null); setErrorSatuan(null); }}>Batal</Button>
                  </InputGroup>
                  {errorSatuan && <div className="small text-danger mt-1">{errorSatuan}</div>}
                </>
              )}
            </Col>
            <Col md={4}>
              <Form.Label>Stok Awal <span className="text-danger"></span></Form.Label>
              <Form.Control
                required
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder="0"
                value={String(form.stok_tersedia)}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/[^0-9]/g, "");
                  const withoutLeadingZero = digitsOnly.replace(/^0+(?=\d)/, "");
                  handleChange("stok_tersedia", withoutLeadingZero === "" ? 0 : Number(withoutLeadingZero));
                }}
              />
            </Col>
            <Col md={12}>
              <Form.Label>Lokasi Penyimpanan</Form.Label>
              <Form.Control
                maxLength={150}
                placeholder="Contoh: Rak C1, Lemari Bahan Las"
                value={form.lokasi_penyimpanan ?? ""}
                onChange={(e) => handleChange("lokasi_penyimpanan", e.target.value)}
              />
              <Form.Text className="text-secondary">Tempat bahan ini disimpan di Ruang Tools. Boleh dikosongkan.</Form.Text>
            </Col>
            {kelolaSatuan && onHapusSatuan && (
              <Col md={12}>
                <div className="border rounded-3 p-3 bg-light">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <span className="fw-semibold small">Daftar satuan</span>
                    <span className="text-secondary small">Satuan yang masih dipakai data tidak bisa dihapus.</span>
                  </div>
                  {infoSatuan && (
                    <Alert variant={infoSatuan.jenis === "sukses" ? "success" : "danger"} className="py-2 small mb-2">
                      {infoSatuan.pesan}
                    </Alert>
                  )}
                  <div className="d-flex flex-wrap gap-2">
                    {daftarSatuan.map((nama) =>
                      konfirmasiHapus === nama ? (
                        <span key={nama} className="d-inline-flex align-items-center gap-2 border border-danger rounded-pill px-3 py-1 bg-white small">
                          Hapus <b>{nama}</b>?
                          <Button size="sm" variant="danger" className="py-0 px-2" disabled={prosesSatuan} onClick={() => hapusSatuanDipilih(nama)}>
                            Ya
                          </Button>
                          <Button size="sm" variant="outline-secondary" className="py-0 px-2" disabled={prosesSatuan} onClick={() => setKonfirmasiHapus(null)}>
                            Batal
                          </Button>
                        </span>
                      ) : (
                        <span key={nama} className="d-inline-flex align-items-center gap-1 border rounded-pill ps-3 pe-1 py-1 bg-white small">
                          {nama}
                          <Button
                            size="sm"
                            variant="link"
                            className="p-0 px-1 text-danger text-decoration-none lh-1"
                            aria-label={`Hapus satuan ${nama}`}
                            title={`Hapus satuan ${nama}`}
                            onClick={() => {
                              setKonfirmasiHapus(nama);
                              setInfoSatuan(null);
                            }}
                          >
                            &times;
                          </Button>
                        </span>
                      )
                    )}
                  </div>
                </div>
              </Col>
            )}
          </Row>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={onClose}>Batal</Button>
          <Button variant="primary" type="submit">
            {isEditMode ? "Simpan Perubahan" : "Tambah Data"}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default ConsumableToolFormModal;