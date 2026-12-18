"use client";
// import node module libraries
import { useEffect, useMemo, useState, useCallback, useRef, createContext, useContext } from "react";
import { exportToExcel, exportToPDF, ExportColumn } from "components/ruangtools/riwayat/common/exportUtils";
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
  IconBox,
  IconMoodEmpty,
} from "@tabler/icons-react";
import { v4 as uuid } from "uuid";

// Redux & Services untuk Universal Scanner
import { useAppDispatch, useAppSelector } from "store/store";
import { fetchTools } from "store/slices/inventoryToolsSlice";
import { scanTool, prosesPeminjamanApi, updateCartItem, removeCartItem } from "services/peminjamanService";
import { ambilKeranjangConsumable, ambilKeranjangTools, urutkanKeranjang } from "lib/keranjang";

import {
  ConsumableItemType,
  ConsumableFormValues,
  ConsumableCartItemType,
} from "types/DataConsumableTypes";

interface ConsumableCartItem extends ConsumableCartItemType {
  id: string;
  cartId?: string | number;
  item_type?: 'tool' | 'consumable';
}

import TanstackTable from "components/table/TanstackTable";
import Flex from "components/common/Flex";

import { getConsumableColumns } from "components/dataconsumable/ColumnDefination";
import ConsumableToolFormModal from "components/dataconsumable/ConsumableFormModal";
import ConsumableDetailModal from "components/dataconsumable/ConsumableDetailModal";
import DeleteConfirmModal from "components/dataconsumable/DeleteConfirmModal";
import CartFAB from "components/dataconsumable/CartFAB";
import CartOffcanvas from "components/common/CartOffcanvas";
import LoanFormModal, { UniversalFormValues } from "components/common/LoanFormModal";
import AddToCartFlyEffect, {
  FlyAnimationItem,
} from "components/dataconsumable/AddToCartFlyEffect";

import {
  getConsumables,
  createConsumable,
  updateConsumable,
  deleteConsumable,
} from "services/consumableService";

import api from "lib/api";
import { saringPencarian } from "lib/pencarian";
import FilterKolom, { OpsiFilter } from "components/table/FilterKolom";
import { usePermission } from "hooks/usePermissions";

function sortByKode(items: ConsumableItemType[]): ConsumableItemType[] {
  return [...items].sort((a, b) =>
    b.kode_barang.localeCompare(a.kode_barang, undefined, { numeric: true })
  );
}

const EXPORT_COLUMNS: ExportColumn[] = [
  { header: "Kode Barang", key: "kode_barang" },
  { header: "Nama Consumable", key: "nama" },
  { header: "Merk", key: "merk" },
  { header: "Tipe", key: "tipe" },
  { header: "ER/E", key: "er_e" },
  { header: "Ukuran", key: "ukuran" },
  { header: "Satuan", key: "satuan" },
  { header: "Stok Tersedia", key: "stok_tersedia" },
];

// Data filter Merk/Tipe dibagikan lewat context, supaya judul kolom tidak dibuat ulang
// (dan popover filternya tidak tertutup) setiap kali pilihan filter berubah.
type KolomFilter = "merk" | "tipe";
interface FilterKolomState {
  opsi: Record<KolomFilter, OpsiFilter[]>;
  terpilih: Record<KolomFilter, string[] | null>;
  ubah: (kolom: KolomFilter, terpilih: string[] | null) => void;
}
const FilterKolomContext = createContext<FilterKolomState | null>(null);

const HeaderFilter = ({ kolom, label }: { kolom: KolomFilter; label: string }) => {
  const f = useContext(FilterKolomContext);
  if (!f) return <>{label}</>;
  return <FilterKolom label={label} opsi={f.opsi[kolom]} terpilih={f.terpilih[kolom]} onChange={(t) => f.ubah(kolom, t)} />;
};

// Nilai kolom untuk filter: kosong ditampilkan sebagai "(Kosong)"
const nilaiFilter = (v: string | null | undefined) => (v ?? "").trim() || "(Kosong)";

const hitungOpsi = <T,>(items: T[], ambil: (item: T) => string | null | undefined): OpsiFilter[] => {
  const hitung = new Map<string, number>();
  items.forEach((item) => {
    const n = nilaiFilter(ambil(item));
    hitung.set(n, (hitung.get(n) ?? 0) + 1);
  });
  return [...hitung.entries()]
    .map(([nilai, jumlah]) => ({ nilai, jumlah }))
    .sort((a, b) => a.nilai.localeCompare(b.nilai, "id"));
};

const DataConsumableManager = () => {
  const dispatch = useAppDispatch();
  const tools = useAppSelector((state) => state.inventoryTools.tools);
  const canManage = usePermission("manage_inventaris");
  const canAddToCart = usePermission("process_transaksi");

  const [consumables, setConsumables] = useState<ConsumableItemType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [activeItem, setActiveItem] = useState<ConsumableItemType | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [cart, setCart] = useState<ConsumableCartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [loanFormOpen, setLoanFormOpen] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmittingCart, setIsSubmittingCart] = useState(false);
  const [outError, setOutError] = useState<string | null>(null);

  // ---- Notifikasi (popup bersama dari FeedbackProvider) ----
  const { notify: showToast } = useFeedback();

  // ---- Timer untuk Debounce API ----
  const debounceTimers = useRef<Map<string | number, NodeJS.Timeout>>(new Map());

  // ---- Lock untuk mencegah klik ganda "Tambah ke Keranjang" sebelum request selesai ----
  const pendingAddRef = useRef<Set<string>>(new Set());

  // ---- Lock untuk mencegah klik ganda tombol hapus item di keranjang ----
  const pendingRemoveRef = useRef<Set<string | number>>(new Set());

  const [flyAnimations, setFlyAnimations] = useState<FlyAnimationItem[]>([]);
  const [searchTerm, setSearchTerm] = useState("");

  const loadConsumables = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getConsumables();
      setConsumables(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data consumable");
    } finally {
      setLoading(false);
    }
  };

  // Isi keranjang (consumable dan alat) selalu diambil dari server, sama seperti di halaman Data Tools.
  // Mengembalikan isi keranjang terbaru (null bila gagal dimuat).
  const loadCart = useCallback(async (): Promise<ConsumableCartItem[] | null> => {
    try {
      const [consumableCart, toolCart] = await Promise.all([ambilKeranjangConsumable(), ambilKeranjangTools()]);

      // Salinan untuk pemindai di halaman lain; sumber datanya tetap server
      localStorage.setItem("global_shared_consumable_cart", JSON.stringify(consumableCart));
      localStorage.setItem("global_shared_tools_cart", JSON.stringify(toolCart));

      const combinedCart = urutkanKeranjang([...consumableCart, ...toolCart] as unknown as ConsumableCartItem[]);
      setCart(combinedCart);
      return combinedCart;
    } catch (err) {
      console.warn("Gagal load keranjang", err);
      return null;
    }
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("token"); 
    if (!token) return; 

    loadConsumables();
    loadCart();
    dispatch(fetchTools()); // Fetch tools untuk Universal Scanner

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === "global_shared_tools_cart" || e.key === "global_shared_consumable_cart") {
        loadCart();
      }
    };

    window.addEventListener("storage", handleStorageChange);

    const handleFocus = () => {
      loadCart();
    };

    window.addEventListener("focus", handleFocus);

    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [loadCart, dispatch]);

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

          // 1. Cari di database Consumable terlebih dahulu
          const foundItem = consumables.find((c) => 
            (c.kode_barang && c.kode_barang.toLowerCase() === scannedCode.toLowerCase()) || c.id === scannedCode
          );

          if (foundItem) {
            const itemDiKeranjang = cart.find((c) => c.consumable_id === foundItem.id && c.item_type === 'consumable');
            const jumlahDiKeranjang = itemDiKeranjang ? itemDiKeranjang.jumlah : 0;
            const tersedia = foundItem.stok_tersedia - jumlahDiKeranjang;

            if (tersedia > 0) {
              try {
                const token = localStorage.getItem("token");
                const userId = localStorage.getItem("userId");
                await api("/consumable-keluar/scan", {
                  method: "POST",
                  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                  body: JSON.stringify({ consumable_id: foundItem.id, jumlah: 1, ...(userId ? { user_id: userId } : {}) }),
                });

                await loadCart();
                setSuccessMessage(`Berhasil: Consumable ${foundItem.nama} ditambahkan ke keranjang.`);
                setTimeout(() => setSuccessMessage(null), 3000);
              } catch (err) {
                showToast(err instanceof Error ? err.message : "Gagal menambah consumable ke keranjang.", "danger");
              }
            } else {
               showToast(`Stok Consumable ${foundItem.nama} sudah habis!`, "danger");
            }
          } 
          // 2. Jika tidak ada di Consumable, cari di database Tools
          else {
            const foundTool = tools.find((t) => 
              (t.kodeBarang && t.kodeBarang.toLowerCase() === scannedCode.toLowerCase()) || t.id === scannedCode
            );

            if (foundTool) {
              const tersedia = foundTool.stok - foundTool.dipinjam;
              if (tersedia > 0) {
                try {
                  await scanTool(foundTool.id, 1);
                  await loadCart();
                  setSuccessMessage(`Berhasil: Tool ${foundTool.namaBarang} ditambahkan ke keranjang.`);
                  setTimeout(() => setSuccessMessage(null), 3000);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : "Gagal menambah alat ke keranjang.", "danger");
                }
              } else {
                  showToast(`Stok Tool ${foundTool.namaBarang} kosong/dipinjam semua.`, "danger");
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
  }, [consumables, tools, cart, loadCart, showToast]);

  const hasilCari = useMemo(() => {
    const denganSisa = consumables.map((item) => {
      // Hitung sisa stok jika barang sedang ada di keranjang
      const itemDiKeranjang = cart.find((c) => c.consumable_id === item.id && c.item_type === 'consumable');
      const jumlahDiKeranjang = itemDiKeranjang ? itemDiKeranjang.jumlah : 0;

      return {
        ...item,
        stok_tersedia: item.stok_tersedia - jumlahDiKeranjang,
      };
    });

    // Pencarian per kata ("cutting 4 resibon"), urutan kata bebas
    return saringPencarian(denganSisa, searchTerm, (item) => [
      item.kode_barang, item.nama, item.merk, item.tipe, item.er_e, item.ukuran, item.satuan,
      Number(item.stok_tersedia) <= 5 ? "perlu restock" : "cukup",
    ]);
  }, [consumables, searchTerm, cart]);

  // ---- Filter kolom Merk & Tipe (muncul setelah pengguna mencari) ----
  // null = semua nilai ditampilkan. Pilihan diambil dari hasil pencarian saat ini.
  const [filterKolom, setFilterKolom] = useState<{ merk: string[] | null; tipe: string[] | null }>({ merk: null, tipe: null });
  const adaPencarian = searchTerm.trim() !== "";

  // Kata kunci berubah = hasil berubah, jadi filter lama dikosongkan
  useEffect(() => {
    setFilterKolom({ merk: null, tipe: null });
  }, [searchTerm]);

  const filteredConsumables = useMemo(() => {
    const { merk, tipe } = filterKolom;
    if (!merk && !tipe) return hasilCari;
    return hasilCari.filter(
      (item) =>
        (!merk || merk.includes(nilaiFilter(item.merk))) &&
        (!tipe || tipe.includes(nilaiFilter(item.tipe)))
    );
  }, [hasilCari, filterKolom]);

  // Pilihan tiap kolom mengikuti filter kolom lainnya (seperti filter di Excel)
  const opsiMerk = useMemo(
    () => hitungOpsi(hasilCari.filter((i) => !filterKolom.tipe || filterKolom.tipe.includes(nilaiFilter(i.tipe))), (i) => i.merk),
    [hasilCari, filterKolom.tipe]
  );
  const opsiTipe = useMemo(
    () => hitungOpsi(hasilCari.filter((i) => !filterKolom.merk || filterKolom.merk.includes(nilaiFilter(i.merk))), (i) => i.tipe),
    [hasilCari, filterKolom.merk]
  );

  const nilaiFilterKolom = useMemo<FilterKolomState>(
    () => ({
      opsi: { merk: opsiMerk, tipe: opsiTipe },
      terpilih: filterKolom,
      ubah: (kolom, terpilih) => setFilterKolom((f) => ({ ...f, [kolom]: terpilih })),
    }),
    [opsiMerk, opsiTipe, filterKolom]
  );

  const openAddModal = () => {
    setActiveItem(null);
    setFormError(null);
    setFormModalOpen(true);
  };

  const openEditModal = useCallback((item: ConsumableItemType) => {
    setActiveItem(consumables.find((c) => c.id === item.id) || item);
    setFormError(null);
    setFormModalOpen(true);
  }, [consumables]);

  const openDetailModal = useCallback((item: ConsumableItemType) => {
    setActiveItem(consumables.find((c) => c.id === item.id) || item);
    setDetailModalOpen(true);
  }, [consumables]);

  const openDeleteModal = useCallback((item: ConsumableItemType) => {
    setActiveItem(consumables.find((c) => c.id === item.id) || item);
    setDeleteModalOpen(true);
  }, [consumables]);

  const exportInfo = () => ({
    kiri: [{ label: "Modul", value: "Ruang Tools" }],
    kanan: [{ label: "Stok Habis", value: `${filteredConsumables.filter((c) => Number(c.stok_tersedia) <= 0).length} item` }],
  });
  const handleExportPDF = () =>
    exportToPDF(filteredConsumables as unknown as Record<string, unknown>[], EXPORT_COLUMNS, "data-consumable", "Data Consumable", exportInfo());
  const handleExportExcel = () =>
    exportToExcel(filteredConsumables as unknown as Record<string, unknown>[], EXPORT_COLUMNS, "data-consumable", "Data Consumable", exportInfo());

  const handleFormSubmit = async (values: ConsumableFormValues) => {
    setFormError(null);
    try {
      if (activeItem) {
        const updated = await updateConsumable(activeItem.id, values);
        setConsumables((prev) =>
          sortByKode(prev.map((c) => (c.id === updated.id ? updated : c)))
        );
      } else {
        const created = await createConsumable(values);
        setConsumables((prev) => sortByKode([created, ...prev]));
      }
      setFormModalOpen(false);
      setActiveItem(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal menyimpan data";
      setFormError(message);
    }
  };

  const handleConfirmDelete = async () => {
    if (!activeItem) return;
    try {
      await deleteConsumable(activeItem.id);
      setConsumables((prev) => prev.filter((c) => c.id !== activeItem.id));
      await loadCart();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus data", "danger");
    } finally {
      setDeleteModalOpen(false);
      setActiveItem(null);
    }
  };

  const handleAddToCart = useCallback(async (
    item: ConsumableItemType,
    event?: React.MouseEvent<HTMLButtonElement>
  ) => {
    // Klik kedua saat request pertama masih diproses -> abaikan
    if (pendingAddRef.current.has(item.id)) return;

    if (item.stok_tersedia <= 0) {
      showToast(`Stok untuk ${item.nama} sudah habis!`, "danger");
      return;
    }

    pendingAddRef.current.add(item.id);

    const rect = event?.currentTarget?.getBoundingClientRect();

    try {
      const token = localStorage.getItem("token");
      const userId = localStorage.getItem("userId");

      await api("/consumable-keluar/scan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          consumable_id: item.id,
          jumlah: 1,
          ...(userId ? { user_id: userId } : {}),
        }),
      });

      await loadCart();

      if (rect) {
        setFlyAnimations((prev) => [
          ...prev,
          {
            id: uuid(),
            startX: rect.left + rect.width / 2,
            startY: rect.top + rect.height / 2,
          },
        ]);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menambah ke keranjang.", "danger");
    } finally {
      pendingAddRef.current.delete(item.id);
    }
  }, [loadCart, showToast]);

  const handleAnimationEnd = (id: string) => {
    setFlyAnimations((prev) => prev.filter((a) => a.id !== id));
  };

  // --- OPTIMISTIC UPDATE + DEBOUNCE: handleUpdateQty ---
  const handleUpdateQty = (cartId: string | number, qty: number) => {
    if (qty < 1) return;
    if (pendingRemoveRef.current.has(cartId)) return; // item sedang dihapus, abaikan perubahan qty

    const targetItem = cart.find(
      (c) => c.id === cartId || c.consumable_id === cartId || c.cartId === cartId
    );
    if (!targetItem) return;

    if (targetItem.item_type === 'consumable') {
      const itemAsli = consumables.find((c) => c.id === targetItem.consumable_id); 
      if (itemAsli && qty > (itemAsli.stok_tersedia + targetItem.jumlah)) {
        showToast("Jumlah melebihi stok yang tersedia!", "warning");
        return;
      }
    }

    // 1. Update State Lokal (UI merespons instan)
    setCart((prevCart) =>
      prevCart.map((c) =>
        c.cartId === cartId || c.id === cartId || c.consumable_id === cartId ? { ...c, jumlah: qty } : c
      )
    );

    // 2. Simpan ke Local Storage (Sinkron antar halaman instan)
    if (targetItem.item_type === 'tool') {
      const savedTools = JSON.parse(localStorage.getItem("global_shared_tools_cart") || "[]");
      const updatedToolCart = savedTools.map((c: any) => (c.cartId === cartId ? { ...c, jumlah: qty } : c));
      localStorage.setItem("global_shared_tools_cart", JSON.stringify(updatedToolCart));
    } else {
      const savedCons = JSON.parse(localStorage.getItem("global_shared_consumable_cart") || "[]");
      const updatedConsCart = savedCons.map((c: any) => (c.id === cartId || c.consumable_id === cartId ? { ...c, jumlah: qty } : c));
      localStorage.setItem("global_shared_consumable_cart", JSON.stringify(updatedConsCart));
    }

    // 3. Batalkan request sebelumnya (Debounce)
    if (debounceTimers.current.has(cartId)) {
      clearTimeout(debounceTimers.current.get(cartId));
    }

    // 4. Jadwalkan ke Backend setelah 500ms
    const timer = setTimeout(async () => {
      try {
        if (targetItem.item_type === 'tool') {
           await updateCartItem(cartId, qty);
        } else {
           const token = localStorage.getItem("token");
           await api(`/consumable-keluar/cart/${targetItem.id}`, {
             method: "PATCH",
             headers: { 
               "Content-Type": "application/json",
               Authorization: `Bearer ${token}` 
             },
             body: JSON.stringify({ qty }),
           });
        }
        debounceTimers.current.delete(cartId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Gagal memperbarui jumlah item.", "danger");
        await loadCart();
      }
    }, 500);

    debounceTimers.current.set(cartId, timer);
  };

  const handleRemoveItem = async (cartId: string | number) => {
    // Klik ganda tombol hapus sebelum request selesai -> abaikan
    if (pendingRemoveRef.current.has(cartId)) return;

    const targetItem = cart.find(
      (c) => c.id === cartId || c.consumable_id === cartId || c.cartId === cartId
    );
    if (!targetItem) return;

    pendingRemoveRef.current.add(cartId);

    // Batalkan update qty (+/-) yang masih tertunda untuk item ini
    if (debounceTimers.current.has(cartId)) {
      clearTimeout(debounceTimers.current.get(cartId));
      debounceTimers.current.delete(cartId);
    }

    setCart((prev) => prev.filter((c) => c.id !== cartId && c.consumable_id !== cartId && c.cartId !== cartId));

    // Hapus di server, lalu ambil ulang keranjang dari server.
    // Item yang ternyata sudah terhapus (mis. dari halaman/tab lain) tidak dianggap gagal.
    try {
      if (targetItem.item_type === 'tool') {
        await removeCartItem(cartId);
      } else {
        await api(`/consumable-keluar/antrean/${targetItem.consumable_id}`, { method: "DELETE" });
      }
      await loadCart();
    } catch (err) {
      const sisa = await loadCart();
      const masihAda = sisa?.some((c) =>
        targetItem.item_type === 'tool'
          ? (c as { toolId?: string }).toolId === (targetItem as { toolId?: string }).toolId
          : c.item_type === 'consumable' && c.consumable_id === targetItem.consumable_id
      );
      if (masihAda) showToast(err instanceof Error ? err.message : "Gagal menghapus item dari keranjang.", "danger");
    } finally {
      pendingRemoveRef.current.delete(cartId);
    }
  };

  const handleLoanSubmit = async (values: UniversalFormValues) => {
    if (cart.length === 0) return;
    setIsSubmittingCart(true);
    setOutError(null);

    try {
      const dicatatOleh = localStorage.getItem("userId");
      const token = localStorage.getItem("token");
      if (!dicatatOleh || !token) {
        throw new Error("Sesi login tidak ditemukan. Silakan login ulang.");
      }

      const pemintaIdVal = values.peminjamId || values.pemintaId || "";
      const hasConsumableItems = cart.some((c) => c.item_type === 'consumable' || !c.item_type);
      const hasToolItems = cart.some((c) => c.item_type === 'tool');

      const apiRequests = [];

      if (hasConsumableItems) {
        const payloadConsumable = {
          peminta_id: pemintaIdVal,
          nama_pekerjaan: values.namaPekerjaan,
          pekerjaan_area: values.areaKerja,
          keterangan: values.keterangan || "",
          dicatat_oleh: dicatatOleh,
        };

        apiRequests.push(
          api("/consumable-keluar/proses", {
            method: "POST",
            headers: { 
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}` 
            },
            body: JSON.stringify(payloadConsumable),
          })
        );
      }

      if (hasToolItems) {
        apiRequests.push(
          prosesPeminjamanApi({
            pemintaId: pemintaIdVal,
            dicatatOleh: dicatatOleh,
            namaPekerjaan: values.namaPekerjaan,
            areaKerja: values.areaKerja,
            spesifikasi: values.spesifikasi || "",
            keterangan: values.keterangan || "",
          })
        );
      }

      if (apiRequests.length > 0) {
        await Promise.all(apiRequests);
      }

      localStorage.removeItem("global_shared_tools_cart");
      localStorage.removeItem("global_shared_consumable_cart");

      setLoanFormOpen(false);
      setCartOpen(false);
      setCart([]);
      setSuccessMessage("Pengeluaran bahan dan peminjaman alat berhasil diproses!");

      await loadConsumables();
      await loadCart();

      setTimeout(() => setSuccessMessage(null), 5000);
    } catch (err) {
      setOutError(
        err instanceof Error ? err.message : "Terjadi kesalahan saat memproses data."
      );
    } finally {
      setIsSubmittingCart(false);
    }
  };

const columns = useMemo(
    () =>
      getConsumableColumns({
        canManage,
        canAddToCart,
        onDetail: openDetailModal,
        onEdit: openEditModal,
        onDelete: openDeleteModal,
                onStockOut: handleAddToCart,
        // Hanya kolom Kode Barang yang boleh di-sort; kolom lain dikunci
        // agar klik header-nya tidak mengubah urutan data.
      }).map((col) => {
        const key = String("accessorKey" in col ? col.accessorKey : "");
        // Kolom Merk & Tipe: tombol filter muncul setelah pengguna mengetik pencarian
        if (adaPencarian && (key === "merk" || key === "tipe")) {
          const kolom = key as KolomFilter;
          const label = kolom === "merk" ? "Merk" : "Tipe";
          return {
            ...col,
            enableSorting: false,
            header: () => <HeaderFilter kolom={kolom} label={label} />,
          } as typeof col;
        }
        return {
        ...col,
        enableSorting:
          "accessorKey" in col && col.accessorKey === "kode_barang",
        // Siklus klik: Neutral → Asc → Desc → Asc (tidak kembali neutral)
        enableSortingRemoval: false,
      };
      }),
    [openDetailModal, openEditModal, openDeleteModal, handleAddToCart, canManage, canAddToCart, adaPencarian]
  );
  
  return (
    <div className="datatools-page">
      {successMessage && (
        <Alert
          variant="success"
          className="d-flex align-items-center gap-2"
          dismissible
          onClose={() => setSuccessMessage(null)}
        >
          <IconCircleCheck size={20} />
          {successMessage}
        </Alert>
      )}

      {outError && (
        <Alert variant="danger" dismissible onClose={() => setOutError(null)}>
          {outError}
        </Alert>
      )}

      <Row>
        <Col>
          <Flex justifyContent="between" alignItems="center" className="page-header mb-4 w-100" breakpoint="md">
            <div>
              <h1 className="mb-2 h2">Data Consumable</h1>
              <p className="text-secondary mb-0">
                Mengelola seluruh data bahan yang terdapat di Ruang Tools.
              </p>
            </div>
            <div>
              {canManage && (
                <Button variant="primary" className="d-flex align-items-center gap-2" onClick={openAddModal}>
                  <IconPlus size={18} /> Tambah Data
                </Button>
              )}
            </div>
          </Flex>
        </Col>
      </Row>

      <Card className="card-lg mb-6">
        <div className="datatools-toolbar border-bottom">
          <Row className="g-2 align-items-center">
            <Col lg={5} md={6}>
              <InputGroup className="datatools-search">
                <InputGroup.Text><IconSearch size={18} /></InputGroup.Text>
                <Form.Control
                  type="search"
                  placeholder="Cari kode, nama, merk, ukuran... (mis. cutting 4)"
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
                Menampilkan <span className="fw-semibold text-body">{filteredConsumables.length}</span> dari {consumables.length} data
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
          {error && <Alert variant="danger">{error}</Alert>}
          {loading ? (
            <div className="text-center py-6">
              <Spinner animation="border" size="sm" className="me-2" /> Memuat data...
            </div>
          ) : consumables.length === 0 ? (
            <div className="datatools-empty text-center py-6">
              <div className="datatools-empty-icon mb-3"><IconBox size={32} /></div>
              <h5 className="mb-1">Belum ada data consumable</h5>
              <p className="text-secondary mb-4">Mulai dengan menambahkan bahan pertama ke Ruang Tools.</p>
              {canManage && (
                <Button variant="primary" className="d-inline-flex align-items-center gap-2" onClick={openAddModal}>
                  <IconPlus size={18} /> Tambah Bahan
                </Button>
              )}
            </div>
          ) : hasilCari.length === 0 ? (
            <div className="datatools-empty text-center py-6">
              <div className="datatools-empty-icon mb-3"><IconMoodEmpty size={32} /></div>
              <h5 className="mb-1">Tidak ada hasil</h5>
              <p className="text-secondary mb-4">Tidak ditemukan bahan yang cocok dengan pencarian.</p>
              <Button variant="outline-secondary" className="d-inline-flex align-items-center gap-2" onClick={() => setSearchTerm("")}>
                <IconX size={18} /> Reset Pencarian
              </Button>
            </div>
          ) : (
            <>
              <FilterKolomContext.Provider value={nilaiFilterKolom}>
                <TanstackTable data={filteredConsumables} columns={columns} pagination isSortable />
              </FilterKolomContext.Provider>
              {filteredConsumables.length === 0 && (
                <p className="text-center text-secondary py-4 mb-0">
                  Tidak ada data untuk filter Merk/Tipe yang dipilih.{" "}
                  <Button variant="link" className="p-0 align-baseline" onClick={() => setFilterKolom({ merk: null, tipe: null })}>
                    Hapus filter
                  </Button>
                </p>
              )}
            </>
          )}
        </CardBody>
      </Card>

      <ConsumableToolFormModal
        show={formModalOpen}
        onClose={() => {
          setFormModalOpen(false);
          setFormError(null);
        }}
        onSubmit={handleFormSubmit}
        initialData={activeItem}
        error={formError}
        existingCodes={consumables.map((c) => c.kode_barang)}
      />

      <ConsumableDetailModal
        show={detailModalOpen}
        onClose={() => setDetailModalOpen(false)}
        consumable={activeItem}
      />
      <DeleteConfirmModal
        show={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
        consumable={activeItem}
      />

      {/* FLOATING ACTION BUTTON KERANJANG */}
      <CartFAB 
        itemCount={cart.length} 
        onClick={async () => {
          await loadCart();
          setCartOpen(true);
        }} 
      />

      {/* OFFCANVAS KERANJANG */}
      <CartOffcanvas
        show={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart as any}
        onProceed={() => {
          setCartOpen(false);
          setLoanFormOpen(true);
        }}
        onUpdateQty={handleUpdateQty}
        onRemove={handleRemoveItem}
      />
      <AddToCartFlyEffect animations={flyAnimations} onAnimationEnd={handleAnimationEnd} />


      {/* MODAL CHECKOUT KELUAR UNIVERSAL */}
      <LoanFormModal
        show={loanFormOpen}
        onClose={() => setLoanFormOpen(false)}
        onSubmit={handleLoanSubmit}
        cartItems={cart as any}
        submitting={isSubmittingCart}
        error={outError}
      />
    </div>
  );
};

export default DataConsumableManager;