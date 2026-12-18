import apiFetch from "lib/api";

// Daftar pilihan satuan di form Data Consumable (disimpan di server, sama untuk semua pengguna)
export interface SatuanItem {
  id: number;
  nama: string;
}

export async function getSatuan(): Promise<SatuanItem[]> {
  return apiFetch<SatuanItem[]>("/satuan-consumable");
}

export async function tambahSatuan(nama: string): Promise<SatuanItem> {
  return apiFetch<SatuanItem>("/satuan-consumable", { method: "POST", body: JSON.stringify({ nama }) });
}

export async function hapusSatuan(id: number): Promise<void> {
  await apiFetch(`/satuan-consumable/${id}`, { method: "DELETE" });
}
