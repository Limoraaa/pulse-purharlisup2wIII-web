"use client";
// import node module libraries
import { exportToExcel, exportToPDF, ExportColumn, ringkasStatus } from "components/ruangtools/riwayat/common/exportUtils";
import { ambilKeranjangConsumable, kelompokkanKeranjangTools, urutkanKeranjang } from "lib/keranjang";
import { saringPencarian } from "lib/pencarian";
import { useFilterKolom, FilterKolomContext, HeaderFilter } from "components/table/FilterKolom";
import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import {
  Row,
  Col,
  Card,
  CardBody,
  Button,
  Spinner,
  Alert,
  InputGroup,
  Form,
} from "react-bootstrap";
import { useFeedback } from "components/common/FeedbackProvider";
import {
  IconPlus,
  IconCircleCheck,
  IconSearch,
  IconX,
  IconTool,
  IconMoodEmpty,
} from "@tabler/icons-react";
import { v4 as uuid } from "uuid";
import useSWR, { useSWRConfig } from "swr";

// Import service layer
import {
  fetchAntrean,
  scanTool,
  updateCartItem,
  removeCartItem,
  prosesPeminjamanApi,
} from "services/peminjamanService";
import { getConsumables } from "services/consumableService"; // Tambahan untuk Universal Scanner

import api from "lib/api";
import { usePermission } from "hooks/usePermissions";

// import redux store
import { useAppDispatch, useAppSelector } from "store/store";
import {
  fetchTools,
  addToolThunk,
  updateToolThunk,
  deleteToolThunk,
} from "store/slices/inventoryToolsSlice";

// import custom types
import {
  ToolItemType,
  ToolFormValues,
  CartItemType,
} from "types/DataToolsTypes";
import { ConsumableItemType } from "types/DataConsumableTypes"; // Tambahan untuk Universal Scanner

// import custom components
import TanstackTable from "components/table/TanstackTable";
import Flex from "components/common/Flex";

import { getDataToolsColumns } from "components/ruangtools/datatools/ColumnDefination";
import ToolFormModal from "components/ruangtools/datatools/ToolFormModal";
import ToolDetailModal from "components/ruangtools/datatools/ToolDetailModal";
import DeleteConfirmModal from "components/ruangtools/datatools/DeleteConfirmModal";
import CartFAB from "components/ruangtools/datatools/CartFAB";
import CartOffcanvas from "components/common/CartOffcanvas";
import LoanFormModal from "components/common/LoanFormModal";
import AddToCartFlyEffect, {
  FlyAnimationItem,
} from "components/ruangtools/datatools/AddToCartFlyEffect";

// Tipe gabungan untuk item keranjang (tools + consumable)
interface UnifiedCartItem extends Partial<CartItemType> {
  cartId?: string | number;
  id?: string | number;
  consumable_id?: string;
  jumlah: number;
  item_type?: "tool" | "consumable";
}

interface LoanSubmitValues {
  peminjamId?: string;
  pemintaId?: string;
  namaPeminjam?: string;
  namaPeminta?: string;
  namaPekerjaan: string;
  areaKerja: string;
  spesifikasi?: string;
  keterangan?: string;
}

// ---- Helper: generate kode barang berikutnya ----
const generateNextKodeBarang = (tools: ToolItemType[]): string => {
  if (tools.length === 0) return "T-001";
  const maxNumber = tools.reduce((max, tool) => {
    const match = tool.kodeBarang.match(/^T-(\d+)$/);
    if (!match) return max;
    const num = parseInt(match[1], 10);
    return num > max ? num : max;
  }, 0);
  const nextNumber = maxNumber + 1;
  return `T-${String(nextNumber).padStart(3, "0")}`;
};

const EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Kode Barang", key: "kodeBarang" },
  { header: "Nama Barang", key: "namaBarang" },
  { header: "Merk", key: "merk" },
  { header: "Tipe", key: "tipe" },
  { header: "Warna", key: "warna" },
  { header: "Ukuran", key: "ukuran" },
  { header: "Lokasi Simpan", key: "lokasiPenyimpanan" },
  { header: "Kondisi", key: "kondisi" },
  { header: "Stok", key: "stok" },
  { header: "Dipinjam", key: "dipinjam" },
  { header: "Tersedia", key: "tersedia" },
];

const DataToolsManager = () => {
  const dispatch = useAppDispatch();
  const { mutate } = useSWRConfig();
  const canManage = usePermission("manage_inventaris");
  const canAddToCart = usePermission("process_transaksi");

  // Data tools dari Redux store
  const tools = useAppSelector((state) => state.inventoryTools.tools);
  const loadingTools = useAppSelector((state) => state.inventoryTools.loadingTools);
  const toolsError = useAppSelector((state) => state.inventoryTools.toolsError);

  // Data consumable untuk Universal Scanner
  const [consumables, setConsumables] = useState<ConsumableItemType[]>([]);

  // ---- State modal ----
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [activeTool, setActiveTool] = useState<ToolItemType | null>(null);
  const [suggestedKodeBarang, setSuggestedKodeBarang] = useState("");

  // ---- State Keranjang Peminjaman ----
  const [cart, setCart] = useState<UnifiedCartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [loanFormOpen, setLoanFormOpen] = useState(false);
  const [submittingLoan, setSubmittingLoan] = useState(false);
  const [loanError, setLoanError] = useState<string | null>(null);

  // ---- Notifikasi (popup bersama dari FeedbackProvider) ----
  const { notify: showToast } = useFeedback();

  // ---- Timer untuk Debounce API ----
  const debounceTimers = useRef<Map<string | number, NodeJS.Timeout>>(new Map());

  // ---- Lock untuk mencegah klik ganda "Tambah ke Peminjaman" sebelum request selesai ----
  const pendingAddRef = useRef<Set<string>>(new Set());

  // ---- Lock untuk mencegah klik ganda tombol hapus item di keranjang ----
  const pendingRemoveRef = useRef<Set<string | number>>(new Set());

  // ---- Animasi "fly to cart" ----
  const [flyAnimations, setFlyAnimations] = useState<FlyAnimationItem[]>([]);

  // ---- Notifikasi ----
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // ---- Toolbar: pencarian ----
  const [searchTerm, setSearchTerm] = useState("");

  // ================= FETCH KERANJANG MENGGUNAKAN SWR & SERVICE =================
  const { data: dbCart } = useSWR("/peminjaman/antrean", fetchAntrean);
  // Consumable di keranjang juga diambil dari server (bukan salinan localStorage)
  // agar sama dengan halaman Data Consumable
  const { data: dbConsumableCart } = useSWR("/consumable-keluar/antrean", ambilKeranjangConsumable);

  useEffect(() => {
    if (!dbCart && !dbConsumableCart) return;
    const groupedToolsCart: UnifiedCartItem[] = kelompokkanKeranjangTools(Array.isArray(dbCart) ? dbCart : []);
    const consumableCart: UnifiedCartItem[] = dbConsumableCart ?? [];

    // Salinan untuk pemindai di halaman lain; sumber datanya tetap server
    localStorage.setItem("global_shared_tools_cart", JSON.stringify(groupedToolsCart));
    localStorage.setItem("global_shared_consumable_cart", JSON.stringify(consumableCart));

    setCart(urutkanKeranjang([...groupedToolsCart, ...consumableCart]));
  }, [dbCart, dbConsumableCart]);

  // Data filter tabel: pencarian per kata ("bor 13" -> Mata Bor ukuran 13), urutan kata bebas
  const hasilCari = useMemo(
    () =>
      saringPencarian(tools, searchTerm, (tool) => [
        tool.kodeBarang, tool.namaBarang, tool.merk, tool.tipe, tool.warna, tool.ukuran, tool.lokasiPenyimpanan, tool.kondisi,
      ]),
    [tools, searchTerm]
  );

  // ---- Filter kolom Merk, Tipe, Warna & Ukuran (muncul setelah pengguna mencari) ----
  const adaPencarian = searchTerm.trim() !== "";
  const KOLOM_FILTER = useMemo(
    () => ({
      merk: (t: ToolItemType) => t.merk,
      tipe: (t: ToolItemType) => t.tipe,
      warna: (t: ToolItemType) => t.warna,
      ukuran: (t: ToolItemType) => t.ukuran,
      lokasiPenyimpanan: (t: ToolItemType) => t.lokasiPenyimpanan,
    }),
    []
  );
  const filterKolom = useFilterKolom(hasilCari, KOLOM_FILTER, searchTerm);
  const filteredTools = filterKolom.hasil;

  // ================= LOAD DATA DARI DATABASE =================
  useEffect(() => {
    dispatch(fetchTools());
    getConsumables().then(setConsumables).catch(console.warn); // Load consumables untuk Universal Scanner
  }, [dispatch]);

  // ================= BARCODE SCANNER UNIVERSAL =================
  const barcodeBuffer = useRef('');
  const lastKeyTime = useRef(Date.now());

  useEffect(() => {
    const handleGlobalScan = async (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const currentTime = Date.now();
      if (currentTime - lastKeyTime.current > 50) barcodeBuffer.current = '';
      lastKeyTime.current = currentTime;

      if (e.key === 'Enter') {
        if (barcodeBuffer.current.length > 3) {
          const scannedCode = barcodeBuffer.current;
          barcodeBuffer.current = ''; 

          // 1. Cari di database Tools terlebih dahulu
          const foundTool = tools.find((t) => 
            (t.kodeBarang && t.kodeBarang.toLowerCase() === scannedCode.toLowerCase()) || t.id === scannedCode
          );

          if (foundTool) {
            const tersedia = foundTool.stok - foundTool.dipinjam;
            if (tersedia > 0) {
              try {
                await scanTool(foundTool.id, 1);
                mutate("/peminjaman/antrean");
                setSuccessMessage(`Berhasil: Tool ${foundTool.namaBarang} ditambahkan ke keranjang.`);
                setTimeout(() => setSuccessMessage(null), 3000);
              } catch (err) {
                showToast(err instanceof Error ? err.message : "Gagal menambah alat ke keranjang.", "danger");
              }
            } else {
               showToast(`Stok Tool ${foundTool.namaBarang} kosong/dipinjam semua.`, "danger");
            }
          } 
          // 2. Jika tidak ada di Tools, cari di database Consumable
          else {
            const foundConsumable = consumables.find((c) => 
              (c.kode_barang && c.kode_barang.toLowerCase() === scannedCode.toLowerCase()) || c.id === scannedCode
            );

            if (foundConsumable) {
              const itemDiKeranjang = cart.find((c) => c.consumable_id === foundConsumable.id && c.item_type === 'consumable');
              const jumlahDiKeranjang = itemDiKeranjang ? itemDiKeranjang.jumlah : 0;
              const tersedia = foundConsumable.stok_tersedia - jumlahDiKeranjang;

              if (tersedia > 0) {
                try {
                  const token = localStorage.getItem("token");
                  const userId = localStorage.getItem("userId");
                  
                  // Tembak API Consumable
                  await api("/consumable-keluar/scan", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                    body: JSON.stringify({ consumable_id: foundConsumable.id, jumlah: 1, ...(userId ? { user_id: userId } : {}) }),
                  });

                  mutate("/consumable-keluar/antrean"); // Ambil ulang keranjang consumable dari server
                  setSuccessMessage(`Berhasil: Consumable ${foundConsumable.nama} ditambahkan ke keranjang.`);
                  setTimeout(() => setSuccessMessage(null), 3000);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : "Gagal menambah consumable ke keranjang.", "danger");
                }
              } else {
                 showToast(`Stok Consumable ${foundConsumable.nama} habis!`, "danger");
              }
            } else {
               showToast(`Barcode tidak terdaftar di sistem manapun: ${scannedCode}`, "warning");
            }
          }
        }
      } else if (e.key.length === 1) {
        barcodeBuffer.current += e.key;
      }
    };

    window.addEventListener('keydown', handleGlobalScan);
    return () => window.removeEventListener('keydown', handleGlobalScan);
  }, [tools, consumables, cart, mutate, showToast]);

  // ================= CRUD TOOLS =================
  const openAddModal = () => {
    setActiveTool(null);
    setSuggestedKodeBarang(generateNextKodeBarang(tools));
    setFormModalOpen(true);
  };

  const openEditModal = (tool: ToolItemType) => {
    setActiveTool(tool);
    setFormModalOpen(true);
  };

  const handleFormSubmit = async (values: ToolFormValues) => {
    try {
      if (activeTool) {
        await dispatch(updateToolThunk({ id: activeTool.id, values })).unwrap();
      } else {
        await dispatch(addToolThunk(values)).unwrap();
      }
      setFormModalOpen(false);
      setActiveTool(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal menyimpan data";
      showToast(message, "danger");
    }
  };

  const openDetailModal = (tool: ToolItemType) => {
    setActiveTool(tool);
    setDetailModalOpen(true);
  };

  const exportInfo = () => ({
    kiri: [{ label: "Modul", value: "Ruang Tools" }],
    kanan: [{ label: "Ringkasan Kondisi", value: ringkasStatus(filteredTools as unknown as Record<string, unknown>[], "kondisi") }],
  });

  const handleExportPDF = () => {
    const dataWithTersedia = filteredTools.map((t) => ({
      ...t,
      tersedia: t.stok - t.dipinjam,
    }));
    exportToPDF(dataWithTersedia as unknown as Record<string, unknown>[], EXPORT_COLUMNS, "data-tools", "Data Tools", exportInfo());
  };

  const handleExportExcel = () => {
    const dataWithTersedia = filteredTools.map((t) => ({
      ...t,
      tersedia: t.stok - t.dipinjam,
    }));
    exportToExcel(dataWithTersedia as unknown as Record<string, unknown>[], EXPORT_COLUMNS, "data-tools", "Data Tools", exportInfo());
  };

  const openDeleteModal = (tool: ToolItemType) => {
    setActiveTool(tool);
    setDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!activeTool) return;
    try {
      await dispatch(deleteToolThunk(activeTool.id)).unwrap();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal menghapus data";
      showToast(message, "danger");
    } finally {
      setDeleteModalOpen(false);
      setActiveTool(null);
    }
  };

  // ================= KERANJANG PEMINJAMAN =================
  const handleAddToCart = useCallback(async (tool: ToolItemType, event: React.MouseEvent<HTMLButtonElement>) => {
    // Klik kedua saat request pertama masih diproses -> abaikan
    if (pendingAddRef.current.has(tool.id)) return;

    const tersedia = tool.stok - tool.dipinjam;
    if (tersedia <= 0) return;

    pendingAddRef.current.add(tool.id);

    const rect = event.currentTarget.getBoundingClientRect();
    setFlyAnimations((prev) => [
      ...prev, 
      { id: uuid(), startX: rect.left + rect.width / 2, startY: rect.top + rect.height / 2 }
    ]);

    try {
      await scanTool(tool.id, 1);
      await mutate("/peminjaman/antrean");
    } catch (err) { 
      showToast(err instanceof Error ? err.message : "Gagal menambah ke keranjang.", "danger");
    } finally {
      pendingAddRef.current.delete(tool.id);
    }
  }, [mutate, showToast]);
  
  const handleAnimationEnd = (id: string) => {
    setFlyAnimations((prev) => prev.filter((a) => a.id !== id));
  };

  // --- OPTIMISTIC UPDATE + DEBOUNCE: handleUpdateQty ---
  const handleUpdateQty = (cartId: string | number, newJumlah: number) => {
    if (newJumlah < 1) return;
    if (pendingRemoveRef.current.has(cartId)) return; // item sedang dihapus, abaikan perubahan qty

    // 1. Update state lokal secara instan (UI merespons tanpa lag)
    setCart((prevCart) =>
      prevCart.map((c) =>
        c.cartId === cartId || c.id === cartId || c.consumable_id === cartId ? { ...c, jumlah: newJumlah } : c
      )
    );

    const targetItem = cart.find((c) => c.cartId === cartId || c.id === cartId || c.consumable_id === cartId);
    if (!targetItem) return;

    // 2. Simpan juga ke Local Storage seketika agar sinkron
    if (targetItem.item_type === "consumable") {
      const savedCons = JSON.parse(localStorage.getItem("global_shared_consumable_cart") || "[]");
      const updated = savedCons.map((c: any) => 
        c.id === cartId || c.consumable_id === cartId ? { ...c, jumlah: newJumlah } : c
      );
      localStorage.setItem("global_shared_consumable_cart", JSON.stringify(updated));
    } else {
      const savedTools = JSON.parse(localStorage.getItem("global_shared_tools_cart") || "[]");
      const updated = savedTools.map((c: any) =>
        c.cartId === cartId || c.id === cartId ? { ...c, jumlah: newJumlah } : c
      );
      localStorage.setItem("global_shared_tools_cart", JSON.stringify(updated));
    }

    // 3. Batalkan request API sebelumnya jika user masih asyik mengetik/ngeklik
    if (debounceTimers.current.has(cartId)) {
      clearTimeout(debounceTimers.current.get(cartId));
    }

    // 4. Jadwalkan pengiriman API setelah user berhenti 500ms
    const timer = setTimeout(async () => {
      try {
        if (targetItem.item_type === "consumable") {
          const token = localStorage.getItem("token");
          await api(`/consumable-keluar/cart/${targetItem.id}`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ qty: newJumlah }),
          });
        } else {
          // Update item jenis Tool ke backend
          await updateCartItem(cartId, newJumlah);
        }

        debounceTimers.current.delete(cartId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Gagal memperbarui jumlah item.", "danger");
      } finally {
        // Samakan dengan server (hasilnya sama dengan tampilan bila sukses, nilai asli bila ditolak)
        mutate(targetItem.item_type === "consumable" ? "/consumable-keluar/antrean" : "/peminjaman/antrean");
      }
    }, 500);

    debounceTimers.current.set(cartId, timer);
  };

  // --- PERBAIKAN BUG OPTIMISTIC UPDATE: handleRemoveFromCart ---
  const handleRemoveFromCart = async (cartId: string | number) => {
    // Klik ganda tombol hapus sebelum request selesai -> abaikan
    if (pendingRemoveRef.current.has(cartId)) return;

    const targetItem = cart.find((c) => c.cartId === cartId || c.id === cartId || c.consumable_id === cartId);
    if (!targetItem) return;

    pendingRemoveRef.current.add(cartId);

    // Batalkan update qty (+/-) yang masih tertunda untuk item ini
    if (debounceTimers.current.has(cartId)) {
      clearTimeout(debounceTimers.current.get(cartId));
      debounceTimers.current.delete(cartId);
    }

    // 1. Hapus secara instan dari state lokal
    setCart((prev) => prev.filter((c) => c.cartId !== cartId && c.id !== cartId && c.consumable_id !== cartId));

    // 2. Hapus di server, lalu ambil ulang keranjang dari server.
    //    Item yang ternyata sudah terhapus (mis. dari halaman/tab lain) tidak dianggap gagal.
    const isConsumable = targetItem.item_type === "consumable";
    const kunci = isConsumable ? "/consumable-keluar/antrean" : "/peminjaman/antrean";
    try {
      if (isConsumable) {
        await api(`/consumable-keluar/antrean/${targetItem.consumable_id}`, { method: "DELETE" });
      } else {
        await removeCartItem(cartId);
      }
      await mutate(kunci);
    } catch (err) {
      const sisa = await mutate(kunci);
      const masihAda = isConsumable
        ? (sisa as { consumable_id?: string }[] | undefined)?.some((c) => c.consumable_id === targetItem.consumable_id)
        : (sisa as { tools_id?: string }[] | undefined)?.some((c) => c.tools_id === targetItem.toolId);
      if (masihAda) showToast(err instanceof Error ? err.message : "Gagal menghapus dari keranjang.", "danger");
    } finally {
      pendingRemoveRef.current.delete(cartId);
    }
  };

  const handleProceedToLoanForm = () => {
    setCartOpen(false);
    setLoanFormOpen(true);
  };

  const handleLoanSubmit = async (values: LoanSubmitValues) => {
    setSubmittingLoan(true);
    setLoanError(null);

    try {
      const dicatatOleh = localStorage.getItem("userId"); 
      const token = localStorage.getItem("token");
      if (!dicatatOleh || !token) {
        throw new Error("Sesi login tidak ditemukan. Silakan login ulang.");
      }

      const pemintaIdValue = values.peminjamId || values.pemintaId;
      if (!pemintaIdValue) {
        throw new Error("Data peminjam tidak ditemukan. Silakan pilih peminjam terlebih dahulu.");
      }

      const hasToolItems = cart.some((c) => c.item_type === "tool" || !c.item_type);
      const hasConsumableItems = cart.some((c) => c.item_type === "consumable");

      const apiRequests = [];

      if (hasToolItems) {
        apiRequests.push(
          prosesPeminjamanApi({
            pemintaId: pemintaIdValue,
            dicatatOleh: dicatatOleh,
            namaPekerjaan: values.namaPekerjaan,
            areaKerja: values.areaKerja,
            spesifikasi: values.spesifikasi || "",
            keterangan: values.keterangan,
          })
        );
      }

      if (hasConsumableItems) {
        apiRequests.push(
          api("/consumable-keluar/proses", {
            method: "POST",
            headers: { 
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}` 
            },
            body: JSON.stringify({
              peminta_id: pemintaIdValue,
              nama_pekerjaan: values.namaPekerjaan,
              pekerjaan_area: values.areaKerja,
              keterangan: values.keterangan || "",
              dicatat_oleh: dicatatOleh,
            }),
          })
        );
      }

      if (apiRequests.length > 0) {
        await Promise.all(apiRequests);
      }

      localStorage.removeItem("global_shared_consumable_cart");
      localStorage.removeItem("global_shared_tools_cart");

      setCart([]);
      setLoanFormOpen(false);
      mutate("/peminjaman/antrean");
      mutate("/consumable-keluar/antrean");
      dispatch(fetchTools());

      setSuccessMessage(
        `Peminjaman untuk ${values.namaPeminjam || values.namaPeminta} berhasil dibuat. Status: Sedang Dipinjam.`
      );
      setTimeout(() => setSuccessMessage(null), 5000);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal membuat peminjaman";
      setLoanError(message);
    } finally {
      setSubmittingLoan(false);
    }
  };

  const columns = useMemo(
    () =>
      getDataToolsColumns({
        canManage,
        canAddToCart,
        onDetail: openDetailModal,
        onEdit: openEditModal,
        onDelete: openDeleteModal,
        onAddToCart: handleAddToCart,
        cartItems: cart
          .filter((c) => c.item_type !== "consumable")
          .map((c) => ({
            toolId: c.toolId ?? "",
            cartId: c.cartId,
            kodeBarang: c.kodeBarang ?? "-",
            namaBarang: c.namaBarang ?? "-",
            jumlah: c.jumlah,
            maxJumlah: c.maxJumlah ?? 99,
                    })),
        // Hanya kolom Kode Barang yang boleh di-sort; kolom lain dikunci
        // agar klik header-nya tidak mengubah urutan data.
      }).map((col) => {
        const key = String("accessorKey" in col ? col.accessorKey : "");
        // Kolom Merk, Tipe, Warna & Ukuran: tombol filter muncul setelah pengguna mengetik pencarian
        if (adaPencarian && key in KOLOM_FILTER) {
          const label = typeof col.header === "string" ? col.header : key;
          return {
            ...col,
            enableSorting: false,
            header: () => <HeaderFilter kolom={key} label={label} />,
          } as typeof col;
        }
        return {
        ...col,
        enableSorting:
          "accessorKey" in col && col.accessorKey === "kodeBarang",
        // Siklus klik: Neutral → Asc → Desc → Asc (tidak kembali neutral)
        enableSortingRemoval: false,
      };
      }),
    [cart, handleAddToCart, canManage, canAddToCart, adaPencarian, KOLOM_FILTER]
  );

  return (
    <div className="datatools-page">
      {successMessage && (
        <Alert variant="success" className="d-flex align-items-center gap-2" dismissible onClose={() => setSuccessMessage(null)}>
          <IconCircleCheck size={20} />
          {successMessage}
        </Alert>
      )}

      {loanError && (
        <Alert variant="danger" dismissible onClose={() => setLoanError(null)}>
          {loanError}
        </Alert>
      )}

      {/* ---- Page Header ---- */}
      <Row>
        <Col>
          <Flex justifyContent="between" alignItems="center" className="page-header mb-4 w-100" breakpoint="md">
            <div>
              <h1 className="mb-2 h2">Data Tools</h1>
              <p className="text-secondary mb-0">
                Mengelola seluruh data peralatan yang terdapat di Ruang Tools.
              </p>
            </div>
            <div>
              {canManage && (
                <Button variant="primary" className="d-flex align-items-center gap-2" onClick={openAddModal}>
                  <IconPlus size={18} />
                  Tambah Data
                </Button>
              )}
            </div>
          </Flex>
        </Col>
      </Row>

      <Card className="card-lg mb-6">
        {/* ---- Toolbar: Search ---- */}
        <div className="datatools-toolbar border-bottom">
          <Row className="g-2 align-items-center">
            <Col lg={5} md={6}>
              <InputGroup className="datatools-search">
                <InputGroup.Text><IconSearch size={18} /></InputGroup.Text>
                <Form.Control
                  type="search"
                  placeholder="Cari kode, nama, merk, ukuran... (mis. bor 13)"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
                {searchTerm && (
                  <Button variant="link" className="datatools-search-clear" onClick={() => setSearchTerm("")}>
                    <IconX size={16} />
                  </Button>
                )}
              </InputGroup>
            </Col>
            <Col lg={4} md={3} className="text-md-end">
              <span className="text-secondary small">
                Menampilkan <span className="fw-semibold text-body">{filteredTools.length}</span> dari {tools.length} data
              </span>
            </Col>
            <Col lg={3} md={3} className="d-flex justify-content-md-end gap-2">
              <Button variant="outline-danger" size="sm" onClick={handleExportPDF}>
                Export PDF
              </Button>
              <Button variant="outline-success" size="sm" onClick={handleExportExcel}>
                Export Excel
              </Button>
            </Col>
          </Row>
        </div>

        <CardBody>
          {toolsError && <Alert variant="danger">{toolsError}</Alert>}
          {loadingTools ? (
            <div className="text-center py-6">
              <Spinner animation="border" size="sm" className="me-2" /> Memuat data...
            </div>
          ) : tools.length === 0 ? (
            <div className="datatools-empty text-center py-6">
              <div className="datatools-empty-icon mb-3"><IconTool size={32} /></div>
              <h5 className="mb-1">Belum ada data tools</h5>
              <p className="text-secondary mb-4">Mulai dengan menambahkan peralatan pertama ke Ruang Tools.</p>
              {canManage && (
                <Button variant="primary" className="d-inline-flex align-items-center gap-2" onClick={openAddModal}>
                  <IconPlus size={18} /> Tambah Data
                </Button>
              )}
            </div>
          ) : hasilCari.length === 0 ? (
            <div className="datatools-empty text-center py-6">
              <div className="datatools-empty-icon mb-3"><IconMoodEmpty size={32} /></div>
              <h5 className="mb-1">Tidak ada hasil</h5>
              <p className="text-secondary mb-4">Tidak ditemukan data yang cocok dengan pencarian.</p>
              <Button variant="outline-secondary" className="d-inline-flex align-items-center gap-2" onClick={() => setSearchTerm("")}>
                <IconX size={18} /> Reset Pencarian
              </Button>
            </div>
          ) : (
            <>
              <FilterKolomContext.Provider value={filterKolom.state}>
                <TanstackTable data={filteredTools} columns={columns} pagination isSortable jumlahBarisKey="pulse-jumlah-baris-tools" resetHalamanKey={JSON.stringify([searchTerm, filterKolom.state.terpilih])} />
              </FilterKolomContext.Provider>
              {filteredTools.length === 0 && (
                <p className="text-center text-secondary py-4 mb-0">
                  Tidak ada data untuk filter kolom yang dipilih.{" "}
                  <Button variant="link" className="p-0 align-baseline" onClick={filterKolom.hapusSemua}>
                    Hapus filter
                  </Button>
                </p>
              )}
            </>
          )}
        </CardBody>
      </Card>

      {/* ---- Modals ---- */}
      <ToolFormModal show={formModalOpen} onClose={() => { setFormModalOpen(false); setActiveTool(null); }} onSubmit={handleFormSubmit} initialData={activeTool} suggestedKodeBarang={suggestedKodeBarang} />
      <ToolDetailModal show={detailModalOpen} onClose={() => setDetailModalOpen(false)} tool={activeTool} />
      <DeleteConfirmModal show={deleteModalOpen} onClose={() => setDeleteModalOpen(false)} onConfirm={handleConfirmDelete} tool={activeTool} />

      {/* ---- Keranjang Peminjaman ---- */}
      <CartFAB itemCount={cart.length} onClick={() => setCartOpen(true)} />
      <CartOffcanvas show={cartOpen} onClose={() => setCartOpen(false)} items={cart} onUpdateQty={handleUpdateQty} onRemove={handleRemoveFromCart} onProceed={handleProceedToLoanForm} />
      <AddToCartFlyEffect animations={flyAnimations} onAnimationEnd={handleAnimationEnd} />


      <LoanFormModal show={loanFormOpen} onClose={() => setLoanFormOpen(false)} onSubmit={handleLoanSubmit} cartItems={cart} submitting={submittingLoan} />
    </div>
  );
};

export default DataToolsManager;